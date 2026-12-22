import { eq, and, inArray, ne } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import {
  isDomainName,
  isPrivateIpv4Cidr,
  isValidIpv4Cidr,
  networkTargetKind,
  normalizeVerificationDomain,
  proofCoversSubdomains,
  singleAddressOf,
  type TargetProofMethod,
} from '@null-ai/contracts';
import type { DatabaseClient } from '@/db/client';
import {
  isLabTarget,
  lookForProof,
  type StandingProofMethod,
  type VerificationCheck,
} from './verificationChecks';
import {
  scopes,
  scopeExclusions,
  scopeTargets,
  runnerScopeAssignments,
  runners,
  type ScopeRow,
  type NewScopeRow,
  type ScopeTargetRow,
} from '@/db/schema';
import {
  ScopeAccessMaterialService,
  type ScopeAccessMaterialContextEntry,
} from './ScopeAccessMaterialService';
import {
  deriveTestingPosture,
  type TestingPosture,
} from './testingPosture';
import {
  buildScopeDomainBoundaryConflictMessage,
  findScopeDomainBoundaryConflict,
  isStrictSubdomainOfTarget,
} from './scopeTargetBoundary';
import type { ComplianceFrameworkKey } from '@/domains/security-ops/compliance/frameworks';
import {
  connectedRepositoryOf,
  createDrizzleCodeSourceStore,
  toPublicCodeSource,
  type CodeSourceStore,
  type PublicCodeSource,
} from '@/domains/security-ops/code-sources/CodeSourceService';
import { scopeVerificationGate } from './securityOpsScopeVerificationGate';
import { AppError, ERROR_CODES, notFound } from '@/shared/errors';
import { decideScopeNamespace, scopeRootOf } from './scopeBoundaryPolicy';

// ============================================================================
// Types
// ============================================================================

export type ImpactTolerance = 'non_destructive' | 'poc' | 'full';

export interface ScopeEngagementBriefInput {
  mission?: string | null;
  impactTolerance?: ImpactTolerance;
  complianceFrameworks?: ComplianceFrameworkKey[] | null;
}

export interface CreateScopeInput extends ScopeEngagementBriefInput {
  name: string;
}

/** A scope's status is not a field to write: see ScopeArchiveService. */
export interface UpdateScopeInput extends ScopeEngagementBriefInput {
  name?: string;
}

export type ScopeTargetType = 'domain' | 'cidr';
/** `none` is a private range: nothing on the internet could prove it, and only a private runner reaches it. */
export type ScopeTargetVerificationMethod = TargetProofMethod | 'none' | 'lab';

export interface AddTargetInput {
  type: ScopeTargetType;
  value: string;
  verificationMethod?: ScopeTargetVerificationMethod;
}

export interface ScopeDetail {
  scope: ScopeWithSummary;
  targets: ScopeTargetRow[];
  exclusions: Array<{ id: string; type: 'domain' | 'cidr'; value: string; createdAt: Date }>;
}

export interface ScopeSummary {
  whiteboxEnabled: boolean;
  connectedRepoCount: number;
  /** Where the scope's code comes from (a folder or a git URL), or null. */
  codeSource: PublicCodeSource | null;
  accessMaterialCount: number;
  targetCount: number;
  verifiedTargetCount: number;
  attachedRunner: ScopeAttachedRunnerSummary | null;
}

export type ScopeWithSummary = ScopeRow & ScopeSummary;

export interface ScopeAttachedRunnerSummary {
  id: string;
  name: string;
  status: string;
  type: string;
  metadata?: Record<string, string> | null;
}

export interface ScopeConnectedRepository {
  id: string;
  fullName: string;
  defaultBranch: string | null;
  ownerLogin: string;
  name: string;
  htmlUrl: string;
}

export interface ScopeContext {
  name: string;
  /** Someone took this scope out of use. Nothing may be tested in it. */
  archived?: boolean;
  executionNetwork: 'external' | 'internal';
  attachedRunner: ScopeAttachedRunnerSummary | null;
  targets: Array<{ type: string; value: string; verified: boolean; verificationMethod: string | null }>;
  exclusions: Array<{ type: 'domain' | 'cidr'; value: string }>;
  mission: string | null;
  impactTolerance: ImpactTolerance;
  complianceFrameworks: ComplianceFrameworkKey[];
  testingPosture: TestingPosture;
  testingPostureReason: string;
  whiteboxEnabled: boolean;
  connectedRepoCount: number;
  connectedRepositories: ScopeConnectedRepository[];
  accessMaterialCount: number;
  accessMaterials: ScopeAccessMaterialContextEntry[];
}

export interface VerificationStatus {
  targetId: string;
  type: string;
  value: string;
  verified: boolean;
  verificationMethod: string | null;
  verificationToken: string | null;
  verifiedAt: Date | null;
  /** The domain whose DNS record proves this target, when it is not the target itself. */
  proofDomain: string | null;
  proofCheckedAt: Date | null;
  /** Since when the published proof has been missing; the target stays verified for a while. */
  proofMissingSince: Date | null;
}

/**
 * The one form a target is stored and compared in: a pasted address loses its protocol, path and
 * `www.` ("https://www.example.com/shop" becomes "example.com"), one IP address becomes a range of one.
 */
export const normalizeScopeTargetValue = (type: ScopeTargetType, value: string): string => {
  if (type === 'domain') return normalizeVerificationDomain(value);
  const address = singleAddressOf(value);
  return address ? `${address}/32` : value.trim();
};

const invalidTarget = (message: string): AppError =>
  new AppError(ERROR_CODES.VALIDATION_INVALID_FORMAT, message);

const assertTargetFormat = (type: ScopeTargetType, value: string): void => {
  if (type === 'domain') {
    if (!isDomainName(value)) {
      throw invalidTarget('Domain targets must be a valid hostname like example.com or api.example.com.');
    }
    return;
  }
  if (!isValidIpv4Cidr(value)) {
    throw invalidTarget(
      'CIDR targets must be valid IPv4 CIDR ranges like 192.168.1.0/24 or single IPs like 192.168.1.10.',
    );
  }
};

/** How a new target is going to be shown to be under the person's control. */
const proofMethodFor = (
  type: ScopeTargetType,
  value: string,
  requested?: string,
): TargetProofMethod | 'none' => {
  if (type === 'domain') {
    if (!requested) return 'dns_txt';
    if (requested === 'dns_txt' || requested === 'http_well_known') return requested;
    throw invalidTarget('Domain targets support dns_txt or http_well_known verification.');
  }

  switch (networkTargetKind(value)) {
    case 'private':
      if (!requested || requested === 'none') return 'none';
      throw invalidTarget('Private ranges do not use DNS or HTTP ownership verification. Leave the method out.');
    case 'address':
      if (!requested || requested === 'http_well_known') return 'http_well_known';
      throw invalidTarget('A public address is verified with a file: use http_well_known.');
    case 'public_range':
      throw invalidTarget(
        `Null AI cannot check who controls a whole public range. Instead of ${value}, add each address on its own, or the domains that point to them.`,
      );
    default:
      throw invalidTarget(`${value} contains addresses reserved for special use, which cannot be tested.`);
  }
};

type ProvenTarget = Pick<
  ScopeTargetRow,
  'type' | 'value' | 'verified' | 'verificationMethod' | 'verificationToken' | 'proofDomain'
>;

/**
 * Whoever proved a domain in its DNS proved every name under it, so a name added below rests on the
 * same record: it stays verified for as long as that record is there, whether or not the domain
 * itself stays in the scope. A file or a practice target proves one host, and passes nothing on.
 */
const proofFromParentDomain = (value: string, targets: readonly ProvenTarget[]) => {
  const parent = targets
    .filter((target) =>
      target.type === 'domain'
      && target.verified
      && proofCoversSubdomains(target.verificationMethod)
      && isStrictSubdomainOfTarget(value, target.value))
    .sort((left, right) => right.value.length - left.value.length)[0];
  return parent
    ? {
        verificationMethod: 'dns_txt' as const,
        verificationToken: parent.verificationToken,
        proofDomain: parent.proofDomain ?? parent.value,
      }
    : null;
};

const newVerificationToken = (): string => randomBytes(16).toString('hex');

// ============================================================================
// Service
// ============================================================================

export class ScopeService {
  private readonly accessMaterialService: ScopeAccessMaterialService;
  private readonly codeSourceStore: CodeSourceStore;

  constructor(private readonly db: DatabaseClient) {
    this.accessMaterialService = new ScopeAccessMaterialService(db);
    this.codeSourceStore = createDrizzleCodeSourceStore(db);
  }

  /** The scopes in use. Archived ones are left out unless asked for. */
  async list(orgId: string, options: { includeArchived?: boolean } = {}): Promise<ScopeWithSummary[]> {
    const rows = await this.db
      .select()
      .from(scopes)
      .where(and(
        eq(scopes.organizationId, orgId),
        options.includeArchived ? undefined : ne(scopes.status, 'archived'),
      ))
      .orderBy(scopes.createdAt);

    const summaries = await this.getScopeSummaryMap(rows.map((row) => row.id));
    return rows.map((row) => this.withScopeSummary(row, summaries.get(row.id)));
  }

  async create(orgId: string, input: CreateScopeInput): Promise<ScopeWithSummary> {
    const [scope] = await this.db
      .insert(scopes)
      .values({
        organizationId: orgId,
        name: input.name,
        executionNetwork: 'external',
        mission: input.mission ?? null,
        impactTolerance: input.impactTolerance ?? 'poc',
        complianceFrameworks: input.complianceFrameworks ?? [],
      } satisfies Partial<NewScopeRow> as NewScopeRow)
      .returning();

    return this.withScopeSummary(scope);
  }

  async getById(orgId: string, scopeId: string): Promise<ScopeDetail> {
    const [scope] = await this.db
      .select()
      .from(scopes)
      .where(and(eq(scopes.id, scopeId), eq(scopes.organizationId, orgId)))
      .limit(1);

    if (!scope) {
      throw notFound('Scope');
    }

    const targets = await this.db
      .select()
      .from(scopeTargets)
      .where(eq(scopeTargets.scopeId, scopeId));

    const exclusions = await this.db
      .select({
        id: scopeExclusions.id,
        type: scopeExclusions.type,
        value: scopeExclusions.value,
        createdAt: scopeExclusions.createdAt,
      })
      .from(scopeExclusions)
      .where(eq(scopeExclusions.scopeId, scopeId));

    return {
      scope: this.withScopeSummary(scope, await this.getScopeSummary(scope.id)),
      targets,
      exclusions: exclusions.map((exclusion) => ({
        ...exclusion,
        type: exclusion.type as 'domain' | 'cidr',
      })),
    };
  }

  async update(orgId: string, scopeId: string, updates: UpdateScopeInput): Promise<ScopeWithSummary> {
    const { complianceFrameworks, ...rest } = updates;
    const normalizedUpdates = {
      ...rest,
      ...(complianceFrameworks !== undefined && {
        complianceFrameworks: complianceFrameworks ?? [],
      }),
    };
    const [updated] = await this.db
      .update(scopes)
      .set({ ...normalizedUpdates, updatedAt: new Date() })
      .where(and(eq(scopes.id, scopeId), eq(scopes.organizationId, orgId)))
      .returning();

    if (!updated) {
      throw notFound('Scope');
    }

    return this.withScopeSummary(updated, await this.getScopeSummary(updated.id));
  }

  // ---- Targets ----

  async addTarget(scopeId: string, input: AddTargetInput): Promise<ScopeTargetRow> {
    const value = normalizeScopeTargetValue(input.type, input.value);
    assertTargetFormat(input.type, value);
    const verificationMethod = proofMethodFor(input.type, value, input.verificationMethod);

    const existingTargets = await this.db
      .select({
        type: scopeTargets.type,
        value: scopeTargets.value,
        verified: scopeTargets.verified,
        verificationMethod: scopeTargets.verificationMethod,
        verificationToken: scopeTargets.verificationToken,
        proofDomain: scopeTargets.proofDomain,
      })
      .from(scopeTargets)
      .where(eq(scopeTargets.scopeId, scopeId));

    if (existingTargets.some((target) => target.type === input.type && target.value === value)) {
      throw new AppError(
        ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
        `${value} is already a target of this scope.`,
        { httpStatus: 409 },
      );
    }

    const conflict = findScopeDomainBoundaryConflict([...existingTargets, { type: input.type, value }]);
    if (conflict) {
      throw new AppError(
        ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
        buildScopeDomainBoundaryConflictMessage(conflict),
        {
          context: {
            expectedBoundary: conflict.expected.boundary,
            existingTarget: conflict.expected.value,
            receivedBoundary: conflict.received.boundary,
            receivedTarget: conflict.received.value,
          },
        },
      );
    }

    // A practice target named exactly in NULL_AI_LAB_TARGETS has no zone or web root to put a proof
    // on; the person's naming it is the proof. Only that exact host, not its subdomains.
    const known = verificationMethod === 'none' ? { verificationMethod: 'none' }
      : input.type !== 'domain' ? null
        : isLabTarget(value) ? { verificationMethod: 'lab' }
          : proofFromParentDomain(value, existingTargets);

    const [target] = await this.db
      .insert(scopeTargets)
      .values({
        scopeId,
        type: input.type,
        value,
        ...(known
          ? { verified: true, verifiedAt: new Date(), ...known }
          : { verified: false, verificationMethod, verificationToken: newVerificationToken() }),
      })
      .returning();
    if (known) scopeVerificationGate.invalidate(scopeId);

    return target;
  }

  /** The target that was removed, or null when this scope has no such target. */
  async removeTarget(scopeId: string, targetId: string): Promise<ScopeTargetRow | null> {
    const [removed] = await this.db
      .delete(scopeTargets)
      .where(and(eq(scopeTargets.id, targetId), eq(scopeTargets.scopeId, scopeId)))
      .returning();
    // Removing the last verified target revokes the scope's authorization to do
    // metered work; drop the cached allow so the next turn re-checks the DB.
    scopeVerificationGate.invalidate(scopeId);
    return removed ?? null;
  }

  /**
   * Look for the published proof now.
   *
   * A target verified by a file can be checked again by DNS: the record then covers the subdomains
   * the file could not. When the record is not there yet, the target stays as verified as it was.
   */
  async verifyTarget(
    scopeId: string,
    targetId: string,
    requestedMethod?: TargetProofMethod,
  ): Promise<VerificationCheck> {
    const target = await this.requireTarget(scopeId, targetId);

    if (target.type === 'cidr' && isPrivateIpv4Cidr(target.value)) {
      if (!target.verified) await this.recordProof(target, 'none');
      return {
        verified: true,
        message: 'Private ranges need no proof of ownership. They are tested from an attached private runner only.',
        reason: 'verified',
      };
    }
    if (target.type === 'cidr' && !singleAddressOf(target.value)) {
      return {
        verified: target.verified,
        message:
          'Null AI cannot check who controls a whole public range. Remove it and add each address on its own, or the domains that point to them.',
        reason: 'invalid',
      };
    }

    if (target.verified && target.proofMissingSince) {
      return this.lookAgain(target, target.verificationMethod as StandingProofMethod);
    }

    const method: TargetProofMethod =
      target.type === 'cidr' ? 'http_well_known'
        : requestedMethod ? requestedMethod
          : target.verificationMethod === 'http_well_known' ? 'http_well_known' : 'dns_txt';

    const wouldCoverMore =
      proofCoversSubdomains(method) && !proofCoversSubdomains(target.verificationMethod);
    if (target.verified && (target.type === 'cidr' || !wouldCoverMore)) {
      return { verified: true, message: `${target.value} is already verified.`, reason: 'verified' };
    }

    // The name may have been added to NULL_AI_LAB_TARGETS after the target was made.
    const proof = target.type === 'domain' && isLabTarget(target.value) ? 'lab' : method;
    const check = await lookForProof({ method: proof, host: target.value, token: target.verificationToken });
    if (check.verified) await this.recordProof(target, proof);
    return check;
  }

  /** The proof was found missing and may be back. The answer counts for every target that rests on it. */
  private async lookAgain(target: ScopeTargetRow, method: StandingProofMethod): Promise<VerificationCheck> {
    const token = target.verificationToken;
    const check = await lookForProof({ method, host: target.proofDomain ?? target.value, token });
    if (check.verified && token) {
      await this.db
        .update(scopeTargets)
        .set({ proofCheckedAt: new Date(), proofMissingSince: null })
        .where(and(eq(scopeTargets.scopeId, target.scopeId), eq(scopeTargets.verificationToken, token)));
    }
    return check;
  }

  async checkVerificationStatus(scopeId: string, targetId: string): Promise<VerificationStatus> {
    const target = await this.requireTarget(scopeId, targetId);
    return {
      targetId: target.id,
      type: target.type,
      value: target.value,
      verified: target.verified,
      verificationMethod: target.verificationMethod,
      verificationToken: target.verificationToken,
      verifiedAt: target.verifiedAt,
      proofDomain: target.proofDomain,
      proofCheckedAt: target.proofCheckedAt,
      proofMissingSince: target.proofMissingSince,
    };
  }

  private async requireTarget(scopeId: string, targetId: string): Promise<ScopeTargetRow> {
    const [target] = await this.db
      .select()
      .from(scopeTargets)
      .where(and(eq(scopeTargets.id, targetId), eq(scopeTargets.scopeId, scopeId)))
      .limit(1);
    if (!target) {
      throw notFound('Target');
    }
    return target;
  }

  /** Keep the method that succeeded: it decides how far the proof reaches and how it is checked again. */
  private async recordProof(
    target: ScopeTargetRow,
    method: ScopeTargetVerificationMethod,
  ): Promise<void> {
    const now = new Date();
    const proven = { verified: true, verifiedAt: now, proofCheckedAt: now, proofMissingSince: null };
    await this.db
      .update(scopeTargets)
      .set({ ...proven, verificationMethod: method, proofDomain: null })
      .where(eq(scopeTargets.id, target.id));

    if (proofCoversSubdomains(method)) {
      const waiting = await this.db
        .select({ id: scopeTargets.id, value: scopeTargets.value })
        .from(scopeTargets)
        .where(and(
          eq(scopeTargets.scopeId, target.scopeId),
          eq(scopeTargets.type, 'domain'),
          eq(scopeTargets.verified, false),
        ));
      const below = waiting.filter((other) => isStrictSubdomainOfTarget(other.value, target.value));
      if (below.length > 0) {
        await this.db
          .update(scopeTargets)
          .set({
            ...proven,
            verificationMethod: method,
            verificationToken: target.verificationToken,
            proofDomain: target.value,
          })
          .where(inArray(scopeTargets.id, below.map((other) => other.id)));
      }
    }
  }

  // ---- Context for agent prompt ----

  async getScopeContext(scopeId: string): Promise<ScopeContext> {
    const [scope] = await this.db
      .select()
      .from(scopes)
      .where(eq(scopes.id, scopeId))
      .limit(1);

    if (!scope) {
      throw notFound('Scope');
    }

    const targets = await this.db
      .select()
      .from(scopeTargets)
      .where(eq(scopeTargets.scopeId, scopeId));

    const exclusions = await this.db
      .select({ type: scopeExclusions.type, value: scopeExclusions.value })
      .from(scopeExclusions)
      .where(eq(scopeExclusions.scopeId, scopeId));

    const [codeSource] = await this.codeSourceStore.listByScopes([scopeId]);
    const connectedRepositories: ScopeConnectedRepository[] =
      codeSource?.status === 'ready' ? [connectedRepositoryOf(codeSource)] : [];
    const accessMaterials = await this.accessMaterialService.listScopeContextMaterials(scopeId);

    const whiteboxEnabled = connectedRepositories.length > 0;
    const accessMaterialCount = accessMaterials.length;
    const { posture: testingPosture, reason: testingPostureReason } = deriveTestingPosture({
      whiteboxEnabled,
      accessMaterialCount,
    });

    return {
      name: scope.name,
      archived: scope.status === 'archived',
      executionNetwork: (scope.executionNetwork === 'internal' ? 'internal' : 'external'),
      attachedRunner: await this.getAttachedRunnerSummary(scopeId),
      targets: targets.map((t) => ({
        type: t.type,
        value: t.value,
        verified: t.verified,
        verificationMethod: t.verificationMethod,
      })),
      exclusions: exclusions.map((exclusion) => ({
        type: exclusion.type as 'domain' | 'cidr',
        value: exclusion.value,
      })),
      mission: scope.mission ?? null,
      impactTolerance: (scope.impactTolerance as ImpactTolerance) ?? 'poc',
      complianceFrameworks: (scope.complianceFrameworks ?? []) as ComplianceFrameworkKey[],
      testingPosture,
      testingPostureReason,
      whiteboxEnabled,
      connectedRepoCount: connectedRepositories.length,
      connectedRepositories,
      accessMaterialCount,
      accessMaterials,
    };
  }

  // ---- Scope enforcement ----

  /**
   * Check if an asset (by kind+value) falls within the scope's verified targets.
   * - Domains: the verified host, and the names under it when its proof covers them
   * - IPs: CIDR containment against verified CIDR roots only
   * - Explicit exclusions always win
   */
  async isAssetInScope(
    scopeId: string,
    kind: string,
    value: string,
  ): Promise<boolean> {
    const [targets, exclusions] = await Promise.all([
      this.db
        .select({
          type: scopeTargets.type,
          value: scopeTargets.value,
          verificationMethod: scopeTargets.verificationMethod,
        })
        .from(scopeTargets)
        .where(and(eq(scopeTargets.scopeId, scopeId), eq(scopeTargets.verified, true))),
      this.db
        .select({ type: scopeExclusions.type, value: scopeExclusions.value })
        .from(scopeExclusions)
        .where(eq(scopeExclusions.scopeId, scopeId)),
    ]);

    if (targets.length === 0) {
      // Fail closed: without verified targets we should not authorize writes.
      return false;
    }

    if (kind !== 'domain' && kind !== 'ip') {
      return false;
    }
    return decideScopeNamespace({
      kind,
      value,
      roots: targets.map(scopeRootOf),
      exclusions: exclusions as Array<{ type: 'domain' | 'cidr'; value: string }>,
    }).allowed;
  }

  private withScopeSummary(scope: ScopeRow, summary?: ScopeSummary): ScopeWithSummary {
      return {
        ...scope,
        whiteboxEnabled: summary?.whiteboxEnabled ?? false,
        connectedRepoCount: summary?.connectedRepoCount ?? 0,
        codeSource: summary?.codeSource ?? null,
        accessMaterialCount: summary?.accessMaterialCount ?? 0,
        targetCount: summary?.targetCount ?? 0,
        verifiedTargetCount: summary?.verifiedTargetCount ?? 0,
        attachedRunner: summary?.attachedRunner ?? null,
      };
    }

  private async getScopeSummary(scopeId: string): Promise<ScopeSummary> {
    const summaries = await this.getScopeSummaryMap([scopeId]);
      return summaries.get(scopeId) ?? {
        whiteboxEnabled: false,
        connectedRepoCount: 0,
        codeSource: null,
        accessMaterialCount: 0,
        targetCount: 0,
        verifiedTargetCount: 0,
        attachedRunner: null,
      };
  }

  private async getScopeSummaryMap(scopeIds: readonly string[]): Promise<Map<string, ScopeSummary>> {
    const normalizedScopeIds = scopeIds.filter((scopeId): scopeId is string => typeof scopeId === 'string' && scopeId.length > 0);
    if (normalizedScopeIds.length === 0) {
      return new Map();
    }

      const [codeSourceRows, targetRows, accessMaterialCounts, runnerRows] = await Promise.all([
        this.codeSourceStore.listByScopes(normalizedScopeIds),
        this.db
        .select({
          scopeId: scopeTargets.scopeId,
          verified: scopeTargets.verified,
        })
        .from(scopeTargets)
        .where(inArray(scopeTargets.scopeId, [...normalizedScopeIds])),
        this.accessMaterialService.getAccessMaterialCountMap(normalizedScopeIds),
        this.db
          .select({
            scopeId: runnerScopeAssignments.scopeId,
            runnerId: runners.id,
            runnerName: runners.name,
            runnerStatus: runners.status,
            runnerType: runners.type,
            runnerMetadata: runners.metadata,
          })
          .from(runnerScopeAssignments)
          .innerJoin(runners, eq(runners.id, runnerScopeAssignments.runnerId))
          .where(inArray(runnerScopeAssignments.scopeId, [...normalizedScopeIds])),
      ]);

      const codeSourceByScopeId = new Map(codeSourceRows.map((row) => [row.scopeId, row]));

      const targetCounts = new Map<string, number>();
      const verifiedTargetCounts = new Map<string, number>();
      for (const row of targetRows) {
        targetCounts.set(row.scopeId, (targetCounts.get(row.scopeId) ?? 0) + 1);
        if (row.verified) {
          verifiedTargetCounts.set(
            row.scopeId,
            (verifiedTargetCounts.get(row.scopeId) ?? 0) + 1,
          );
        }
      }

      const runnerByScopeId = new Map<string, ScopeAttachedRunnerSummary>();
      for (const row of runnerRows) {
        runnerByScopeId.set(row.scopeId, {
          id: row.runnerId,
          name: row.runnerName,
          status: row.runnerStatus,
          type: row.runnerType,
          metadata: row.runnerMetadata,
        });
      }

      return new Map(
        normalizedScopeIds.map((scopeId) => {
          const codeSource = codeSourceByScopeId.get(scopeId) ?? null;
          const connectedRepoCount = codeSource?.status === 'ready' ? 1 : 0;
          return [
            scopeId,
            {
              connectedRepoCount,
              whiteboxEnabled: connectedRepoCount > 0,
              codeSource: toPublicCodeSource(codeSource),
              accessMaterialCount: accessMaterialCounts.get(scopeId) ?? 0,
              targetCount: targetCounts.get(scopeId) ?? 0,
              verifiedTargetCount: verifiedTargetCounts.get(scopeId) ?? 0,
              attachedRunner: runnerByScopeId.get(scopeId) ?? null,
            },
          ];
        }),
      );
  }

  async getAttachedRunnerSummary(scopeId: string): Promise<ScopeAttachedRunnerSummary | null> {
    const [row] = await this.db
      .select({
        id: runners.id,
        name: runners.name,
        status: runners.status,
        type: runners.type,
        metadata: runners.metadata,
      })
      .from(runnerScopeAssignments)
      .innerJoin(runners, eq(runners.id, runnerScopeAssignments.runnerId))
      .where(eq(runnerScopeAssignments.scopeId, scopeId))
      .limit(1);

    if (!row) {
      return null;
    }

    return row;
  }
}
