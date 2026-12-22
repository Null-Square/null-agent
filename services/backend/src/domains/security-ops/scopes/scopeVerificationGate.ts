/**
 * Scope target ownership gate — single source of truth for "may this scope do
 * metered, scope-contextual work?".
 *
 * Proven ownership is an authorization boundary, not a billing rule: a scope
 * with no verified target may not start runs, and may not run assistant chat
 * turns that inject that scope's targets, findings, assets, and RoE into a
 * model prompt. Nor may a scope someone archived: that is how they say "stop
 * testing this". Nor may one whose only verified target is a private range
 * while public targets beside it are unverified: a private range verifies
 * itself, so it must not open the way to anything else. Every path that costs
 * or touches something resolves the answer here so a new path cannot silently
 * skip the check.
 *
 * Enforcement layers:
 *   1. `PreTurnChecks` (authoritative) — halts any turn on a scope-bound
 *      session before a model call, regardless of HTTP entry point.
 *   2. Route handlers — reject up front with a typed error so the client gets
 *      a clean 403 instead of a session that immediately halts.
 *   3. Frontend — renders a verify CTA instead of a composer.
 */

import { eq } from 'drizzle-orm';
import { isTargetProofMethod } from '@null-ai/contracts';
import type { DatabaseClient } from '@/db/client';
import { scopes, scopeTargets } from '@/db/schema';
import { AppError, ERROR_CODES } from '@/shared/errors';

export type ScopeVerificationBlockReason =
  | 'archived'
  | 'no_target'
  | 'unverified'
  | 'public_unverified'
  | 'lookup_failed';

/** Surface deciding the wording; the rule itself is identical everywhere. */
export type ScopeVerificationSurface = 'run' | 'assistant';

export interface ScopeOwnership {
  archived?: boolean;
  targets: ReadonlyArray<{ verified: boolean; verificationMethod?: string | null }>;
}

export interface ScopeVerificationStatus {
  verified: boolean;
  reason?: ScopeVerificationBlockReason;
}

export const SCOPE_VERIFICATION_MESSAGES: Record<
  ScopeVerificationSurface,
  Record<ScopeVerificationBlockReason, string>
> = {
  run: {
    archived: 'This scope is archived. Restore it to test its targets again.',
    no_target: 'Add a target to this scope and verify it before starting an assessment.',
    unverified: 'Verify a target of this scope before starting an assessment.',
    public_unverified:
      'This scope also names public targets nobody has verified. Verify at least one of them, or remove them, before starting an assessment.',
    lookup_failed: 'Could not check who controls the targets of this scope. Try again shortly.',
  },
  assistant: {
    archived: 'This scope is archived. Restore it to ask about it again.',
    no_target: 'Add a target to this scope and verify it before using the assistant.',
    unverified: 'Verify a target of this scope before using the assistant.',
    public_unverified:
      'This scope also names public targets nobody has verified. Verify at least one of them, or remove them, before using the assistant.',
    lookup_failed: 'Could not check who controls the targets of this scope. Try again shortly.',
  },
};

export const scopeVerificationMessage = (
  reason: ScopeVerificationBlockReason,
  surface: ScopeVerificationSurface,
): string => SCOPE_VERIFICATION_MESSAGES[surface][reason];

/** Pure rule. Callers that already hold the targets (run creation) use it directly. */
export const evaluateScopeVerification = (scope: ScopeOwnership): ScopeVerificationStatus => {
  if (scope.archived) {
    return { verified: false, reason: 'archived' };
  }
  if (scope.targets.length === 0) {
    return { verified: false, reason: 'no_target' };
  }
  const verified = scope.targets.filter((target) => target.verified);
  if (verified.length === 0) {
    return { verified: false, reason: 'unverified' };
  }
  const somethingLeftOut = verified.length < scope.targets.length;
  if (somethingLeftOut && !verified.some((target) => isTargetProofMethod(target.verificationMethod))) {
    return { verified: false, reason: 'public_unverified' };
  }
  return { verified: true };
};

/** Positive results only, so verifying unblocks on the very next turn. */
const DEFAULT_ALLOW_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 5_000;

export class ScopeVerificationGate {
  private readonly allowCache = new Map<string, number>();

  constructor(
    private readonly db: DatabaseClient,
    private readonly allowCacheTtlMs: number = DEFAULT_ALLOW_CACHE_TTL_MS,
  ) {}

  private async load(scopeId: string): Promise<ScopeOwnership> {
    const rows = await this.db
      .select({
        status: scopes.status,
        verified: scopeTargets.verified,
        verificationMethod: scopeTargets.verificationMethod,
      })
      .from(scopes)
      .leftJoin(scopeTargets, eq(scopeTargets.scopeId, scopes.id))
      .where(eq(scopes.id, scopeId));

    return {
      archived: rows[0]?.status === 'archived',
      // A scope without targets still gives one row, with nothing in it.
      targets: rows.flatMap(({ verified, verificationMethod }) =>
        verified === null ? [] : [{ verified, verificationMethod }]),
    };
  }

  /**
   * Never throws — a lookup failure resolves to `lookup_failed`, which callers
   * treat as blocked. Ownership checks fail closed; unlike the credit check,
   * "we could not tell" must not mean "allowed".
   */
  async check(scopeId: string): Promise<ScopeVerificationStatus> {
    const trimmed = typeof scopeId === 'string' ? scopeId.trim() : '';
    if (!trimmed) {
      return { verified: false, reason: 'no_target' };
    }

    const allowedUntil = this.allowCache.get(trimmed);
    if (typeof allowedUntil === 'number' && allowedUntil > Date.now()) {
      return { verified: true };
    }

    try {
      const status = evaluateScopeVerification(await this.load(trimmed));
      if (status.verified) {
        this.rememberAllowed(trimmed);
      }
      return status;
    } catch {
      return { verified: false, reason: 'lookup_failed' };
    }
  }

  async assert(
    scopeId: string,
    surface: ScopeVerificationSurface,
  ): Promise<void> {
    const status = await this.check(scopeId);
    if (status.verified) {
      return;
    }
    const reason = status.reason ?? 'unverified';
    const message = scopeVerificationMessage(reason, surface);
    throw new AppError(ERROR_CODES.SCOPE_TARGET_UNVERIFIED, message, {
      userMessage: message,
      context: { scopeId, reason },
    });
  }

  /** Called whenever a scope's targets or its status change, so revocation is immediate. */
  invalidate(scopeId: string): void {
    if (typeof scopeId === 'string' && scopeId.trim()) {
      this.allowCache.delete(scopeId.trim());
    }
  }

  private rememberAllowed(scopeId: string): void {
    if (this.allowCache.size >= MAX_CACHE_ENTRIES) {
      this.allowCache.clear();
    }
    this.allowCache.set(scopeId, Date.now() + this.allowCacheTtlMs);
  }
}
