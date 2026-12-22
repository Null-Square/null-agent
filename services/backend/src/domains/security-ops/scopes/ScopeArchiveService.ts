import { and, eq, notInArray } from 'drizzle-orm';
import type { DatabaseClient } from '@/db/client';
import { automations, runs, scopes } from '@/db/schema';
import { RUN_TERMINAL_STATUSES } from '@/domains/security-ops/runs/lifecyclePredicates';
import { AppError, ERROR_CODES } from '@/shared/errors';
import { logger } from '@/shared/logger';
import type { ScopeVerificationGate } from './scopeVerificationGate';
import { scopeVerificationGate } from './securityOpsScopeVerificationGate';

export interface ScopeArchiveResult {
  automationsTurnedOff: number;
  runsCancelled: number;
}

export type CancelScopeRun = (run: { organizationId: string; runId: string }) => Promise<void>;

/**
 * Takes a scope out of use and keeps everything it found.
 *
 * From then on nothing tests its targets: the verification gate refuses the scope, its automations
 * are off and its running assessments stop. Restoring it brings the scope back, not its automations;
 * whoever restores it decides which of those should run again.
 */
export class ScopeArchiveService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly cancelRun: CancelScopeRun,
    private readonly gate: Pick<ScopeVerificationGate, 'invalidate'> = scopeVerificationGate,
  ) {}

  async archive(organizationId: string, scopeId: string): Promise<ScopeArchiveResult> {
    const automationsTurnedOff = await this.db.transaction(async (tx) => {
      const db = tx as unknown as DatabaseClient;
      await this.setStatus(db, organizationId, scopeId, 'archived');
      const turnedOff = await db
        .update(automations)
        .set({ isActive: false, nextRunAt: null, updatedAt: new Date() })
        .where(and(eq(automations.scopeId, scopeId), eq(automations.isActive, true)))
        .returning({ id: automations.id });
      return turnedOff.length;
    });
    // Before stopping anything: an assessment that is between two steps finds the door shut.
    this.gate.invalidate(scopeId);

    const live = await this.db
      .select({ id: runs.id })
      .from(runs)
      .where(and(
        eq(runs.organizationId, organizationId),
        eq(runs.scopeId, scopeId),
        notInArray(runs.status, [...RUN_TERMINAL_STATUSES]),
      ));
    const outcomes = await Promise.allSettled(
      live.map((run) => this.cancelRun({ organizationId, runId: run.id })),
    );
    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'rejected') {
        logger.warn({ err: outcome.reason, scopeId, runId: live[index].id }, '[scopes] A run of an archived scope did not stop cleanly');
      }
    });

    return { automationsTurnedOff, runsCancelled: live.length };
  }

  async restore(organizationId: string, scopeId: string): Promise<void> {
    await this.setStatus(this.db, organizationId, scopeId, 'active');
    this.gate.invalidate(scopeId);
  }

  private async setStatus(
    db: DatabaseClient,
    organizationId: string,
    scopeId: string,
    status: 'active' | 'archived',
  ): Promise<void> {
    const [updated] = await db
      .update(scopes)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(scopes.id, scopeId), eq(scopes.organizationId, organizationId)))
      .returning({ id: scopes.id });
    if (!updated) throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 'Scope not found');
  }
}
