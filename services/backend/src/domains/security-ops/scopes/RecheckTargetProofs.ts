import { and, eq, inArray, ne } from 'drizzle-orm';
import {
  PROOF_GRACE_DAYS,
  PROOF_RECHECK_HOURS,
  buildTargetVerificationInstructions,
} from '@null-ai/contracts';

import type { DatabaseClient } from '@/db/client';
import { scopes, scopeTargets } from '@/db/schema';
import { NotificationType, notifyInApp } from '@/domains/platform/notifications/notificationService';
import { AuditService } from '@/domains/security-ops/audit/AuditService';
import { recordAudit } from '@/domains/security-ops/audit/recordAudit';
import { organizationRecipients } from '@/domains/security-ops/organization/organizationRecipients';
import { logger } from '@/shared/logger';
import { scopeVerificationGate } from './securityOpsScopeVerificationGate';
import { lookForProof, type StandingProof, type StandingProofMethod } from './verificationChecks';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CHECKS_AT_ONCE = 8;

/** One proof and every target of the scope that rests on it. */
interface Proof extends StandingProof {
  organizationId: string;
  scopeId: string;
  targets: Array<{ id: string; value: string }>;
  lastCheckedAt: number;
  missingSince: Date | null;
}

export interface RecheckResult {
  checked: number;
  missing: number;
  lapsed: number;
}

const dayMonthYear = (date: Date): string =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const namesOf = (proof: Proof): string => {
  const others = proof.targets.length - 1;
  const first = proof.targets.find((target) => target.value === proof.host) ?? proof.targets[0];
  return others === 0 ? first.value : `${first.value} and ${others} more ${others === 1 ? 'target' : 'targets'}`;
};

/** What is missing, and what would put it back. */
const describeMissing = (proof: Proof): { missing: string; remedy: string } => {
  if (proof.method === 'lab') {
    return {
      missing: `${proof.host} is no longer listed in NULL_AI_LAB_TARGETS`,
      remedy: 'List it there again',
    };
  }
  if (proof.method === 'none') {
    return {
      missing: `${proof.host} is not named in NULL_AI_PRIVATE_NETWORKS, so the sandbox cannot reach it`,
      remedy: 'Name it there',
    };
  }
  const steps = buildTargetVerificationInstructions(proof.host, proof.token ?? '');
  return proof.method === 'dns_txt'
    ? {
        missing: `The TXT record at ${steps.dnsHost} is gone or has changed`,
        remedy: `Set it to ${steps.expectedValue}`,
      }
    : {
        missing: `The file at ${steps.httpUrl} is gone or has changed`,
        remedy: `Publish it again with the text ${steps.expectedValue}`,
      };
};

/**
 * Looks at every published proof again, because owning a domain is not for ever: it is sold, it
 * expires, a client's contract ends.
 *
 * Only a proof that is definitely gone counts. A resolver that does not answer or a site that is
 * down says nothing about who owns it, and is asked again at the next round. A missing proof is
 * reported once, with a date; the targets are tested until then and not after.
 */
export class RecheckTargetProofs {
  private readonly audit: Pick<AuditService, 'log'>;

  constructor(
    private readonly db: DatabaseClient,
    private readonly deps: {
      look?: typeof lookForProof;
      notify?: typeof notifyInApp;
      audit?: Pick<AuditService, 'log'>;
      now?: () => Date;
    } = {},
  ) {
    this.audit = deps.audit ?? new AuditService(db);
  }

  async run(options: { limit?: number } = {}): Promise<RecheckResult> {
    const now = this.deps.now?.() ?? new Date();
    const due = (await this.loadProofs())
      .filter((proof) => now.getTime() - proof.lastCheckedAt >= PROOF_RECHECK_HOURS * HOUR_MS)
      .sort((left, right) => left.lastCheckedAt - right.lastCheckedAt)
      .slice(0, options.limit ?? 500);

    const result: RecheckResult = { checked: 0, missing: 0, lapsed: 0 };
    for (let start = 0; start < due.length; start += CHECKS_AT_ONCE) {
      const outcomes = await Promise.all(
        due.slice(start, start + CHECKS_AT_ONCE).map((proof) => this.recheck(proof, now)),
      );
      for (const outcome of outcomes) {
        if (outcome) result.checked += 1;
        if (outcome === 'missing') result.missing += 1;
        if (outcome === 'lapsed') result.lapsed += 1;
      }
    }

    if (due.length > 0) logger.info({ due: due.length, ...result }, '[TargetProofs] Looked at published proofs again');
    return result;
  }

  private async loadProofs(): Promise<Proof[]> {
    const rows = await this.db
      .select({
        id: scopeTargets.id,
        scopeId: scopeTargets.scopeId,
        organizationId: scopes.organizationId,
        value: scopeTargets.value,
        method: scopeTargets.verificationMethod,
        token: scopeTargets.verificationToken,
        proofDomain: scopeTargets.proofDomain,
        verifiedAt: scopeTargets.verifiedAt,
        checkedAt: scopeTargets.proofCheckedAt,
        missingSince: scopeTargets.proofMissingSince,
      })
      .from(scopeTargets)
      .innerJoin(scopes, and(eq(scopes.id, scopeTargets.scopeId), ne(scopes.status, 'archived')))
      .where(and(
        eq(scopeTargets.verified, true),
        inArray(scopeTargets.verificationMethod, ['dns_txt', 'http_well_known', 'lab', 'none'] satisfies StandingProofMethod[]),
      ));

    const proofs = new Map<string, Proof>();
    for (const row of rows) {
      const host = row.proofDomain ?? row.value;
      const key = JSON.stringify([row.scopeId, row.method, host, row.token]);
      const lastCheckedAt = (row.checkedAt ?? row.verifiedAt)?.getTime() ?? 0;
      const known = proofs.get(key);
      if (!known) {
        proofs.set(key, {
          organizationId: row.organizationId,
          scopeId: row.scopeId,
          method: row.method as StandingProofMethod,
          host,
          token: row.token,
          targets: [{ id: row.id, value: row.value }],
          lastCheckedAt,
          missingSince: row.missingSince,
        });
        continue;
      }
      known.targets.push({ id: row.id, value: row.value });
      known.lastCheckedAt = Math.min(known.lastCheckedAt, lastCheckedAt);
      if (row.missingSince && (!known.missingSince || row.missingSince < known.missingSince)) {
        known.missingSince = row.missingSince;
      }
    }
    return [...proofs.values()];
  }

  private async recheck(proof: Proof, now: Date): Promise<'present' | 'missing' | 'lapsed' | null> {
    const { reason } = await (this.deps.look ?? lookForProof)(proof);
    if (reason === 'verified') {
      await this.write(proof, { proofCheckedAt: now, proofMissingSince: null });
      return 'present';
    }
    if (reason !== 'not_found' && reason !== 'mismatch') return null;

    const missingSince = proof.missingSince ?? now;
    if (now.getTime() - missingSince.getTime() >= PROOF_GRACE_DAYS * DAY_MS) {
      await this.lapse(proof, missingSince, now);
      return 'lapsed';
    }
    await this.write(proof, { proofCheckedAt: now, proofMissingSince: missingSince });
    if (!proof.missingSince) await this.warn(proof, missingSince);
    return 'missing';
  }

  private async write(proof: Proof, values: Partial<typeof scopeTargets.$inferInsert>): Promise<void> {
    await this.db
      .update(scopeTargets)
      .set(values)
      .where(inArray(scopeTargets.id, proof.targets.map((target) => target.id)));
  }

  private async warn(proof: Proof, missingSince: Date): Promise<void> {
    const { missing, remedy } = describeMissing(proof);
    const until = dayMonthYear(new Date(missingSince.getTime() + PROOF_GRACE_DAYS * DAY_MS));
    await this.tell(proof, {
      title: `Proof of ownership missing for ${proof.host}`,
      message: `${missing}. ${remedy} by ${until}, or Null AI stops testing ${namesOf(proof)}.`,
    });
  }

  private async lapse(proof: Proof, missingSince: Date, now: Date): Promise<void> {
    await this.write(proof, {
      verified: false,
      verifiedAt: null,
      verificationMethod: proof.method === 'http_well_known' ? 'http_well_known' : 'dns_txt',
      proofDomain: null,
      proofCheckedAt: now,
      proofMissingSince: null,
    });
    scopeVerificationGate.invalidate(proof.scopeId);

    const { missing, remedy } = describeMissing(proof);
    for (const target of proof.targets) {
      await recordAudit(this.audit, {
        organizationId: proof.organizationId,
        actorId: proof.scopeId,
        actorType: 'system',
        action: 'scope.target_verification_lapsed',
        resourceType: 'scope_target',
        resourceId: target.id,
        changes: {
          before: { scopeId: proof.scopeId, value: target.value, verified: true, verificationMethod: proof.method },
          after: { verified: false },
        },
        metadata: { reason: missing, missingSince: missingSince.toISOString() },
      });
    }
    await this.tell(proof, {
      title: `${proof.host} is no longer verified`,
      message:
        `${missing}, since ${dayMonthYear(missingSince)}. Null AI no longer tests ${namesOf(proof)}. ` +
        `To go on: ${remedy.charAt(0).toLowerCase()}${remedy.slice(1)}, then verify the target again.`,
    });
  }

  private async tell(proof: Proof, news: { title: string; message: string }): Promise<void> {
    const people = await organizationRecipients(this.db, proof.organizationId);
    for (const userId of people) {
      await (this.deps.notify ?? notifyInApp)({
        userId,
        type: NotificationType.WARNING,
        link: `/scopes/${proof.scopeId}`,
        data: { scopeId: proof.scopeId, targetIds: proof.targets.map((target) => target.id) },
        ...news,
      });
    }
  }
}
