import { and, eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseClient } from '@/db/client';
import {
  assets,
  runEvents,
  runs,
  type CodeReviewContext,
  type CodeReviewOperation,
  type RunRow,
  type RunWorkflowDiscipline,
  type RunTrigger,
} from '@/db/schema';
import type { ScopeContext } from '@/domains/security-ops/scopes/ScopeService';
import { AppError, ERROR_CODES } from '@/shared/errors';
import { publishLiveEvent } from '@/app/adapters/events/liveEventBus';
import type { ComplianceFrameworkKey, ModelCategory } from '@null-ai/contracts';
import {
  RUN_ACTIVE_STATUSES,
  VULNERABILITY_GOAL_HINTS,
  evaluateRunPrerequisites,
  goalMatchesAnyHint,
  normalizeAssignedSkillSlugs,
  normalizeGoal,
  type CreateRunRecordResult,
  type RunPrerequisiteWarning,
} from './RunLifecycleHelpers';
import { validateRunWorkflowIdentity } from './codeReviewRunContext';

export class RunCreationService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly maxConcurrentRunsPerScope: number,
  ) {}

  async getByIdempotencyKey(orgId: string, idempotencyKey: string): Promise<RunRow | null> {
    const normalized = idempotencyKey.trim();
    if (!normalized) return null;

    const [existing] = await this.db
      .select()
      .from(runs)
      .where(and(eq(runs.organizationId, orgId), eq(runs.idempotencyKey, normalized)))
      .limit(1);

    return existing ?? null;
  }

  async enforceScopeConcurrencyLimit(
    orgId: string,
    scopeId: string,
    workflowDiscipline: RunWorkflowDiscipline = 'pentest',
  ): Promise<void> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(runs)
      .where(
        and(
          eq(runs.organizationId, orgId),
          eq(runs.scopeId, scopeId),
          eq(runs.workflowDiscipline, workflowDiscipline),
          inArray(runs.status, RUN_ACTIVE_STATUSES),
        ),
      );

    const activeCount = Number(row?.count ?? 0);
    if (activeCount < this.maxConcurrentRunsPerScope) {
      return;
    }

    throw new AppError(
      ERROR_CODES.RESOURCE_LIMIT_REACHED,
      `Scope ${workflowDiscipline} run limit reached (${this.maxConcurrentRunsPerScope} concurrent runs). Wait for an active ${workflowDiscipline} run to finish.`,
    );
  }

  async createRunRecord(params: {
    orgId: string;
    scopeId: string;
    userId: string;
    sessionId?: string | null;
    goal: string;
    title?: string | null;
    modelId?: string | null;
    modelCategory?: ModelCategory | null;
    plan?: string | null;
    missionEnvelope?: unknown;
    plannerSessionId?: string | null;
    executorSessionId?: string | null;
    assignedSkillSlugs?: string[] | null;
    workflowDiscipline?: RunWorkflowDiscipline;
    codeReviewOperation?: CodeReviewOperation | null;
    codeReviewContext?: CodeReviewContext | null;
    complianceFrameworkKey?: ComplianceFrameworkKey | null;
    trigger: RunTrigger;
    idempotencyKey?: string | null;
    replaceFailedIdempotentRun?: boolean;
    launchPayload?: Record<string, unknown> | null;
  }): Promise<CreateRunRecordResult> {
    const now = new Date();
    const idempotencyKey = params.idempotencyKey?.trim() || null;
    const normalizedGoal = params.goal.trim();
    if (!normalizedGoal) {
      throw new AppError(ERROR_CODES.VALIDATION_MISSING_REQUIRED, 'goal is required');
    }
    const workflowDiscipline = params.workflowDiscipline ?? 'pentest';
    const identityValidation = validateRunWorkflowIdentity({
      workflowDiscipline,
      complianceFrameworkKey: params.complianceFrameworkKey,
      codeReviewOperation: params.codeReviewOperation,
      codeReviewContext: params.codeReviewContext,
    });
    if (!identityValidation.ok) {
      throw new AppError(
        ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
        `Invalid ${workflowDiscipline} run identity: ${identityValidation.issues.join('; ')}`,
      );
    }
    const values = {
      organizationId: params.orgId,
      scopeId: params.scopeId,
      userId: params.userId,
      sessionId: params.sessionId,
      modelId: params.modelId?.trim() || null,
      modelCategory: params.modelCategory ?? null,
      title: params.title?.trim() || null,
      goal: normalizedGoal,
      plan: params.plan?.trim() || null,
      missionEnvelope: params.missionEnvelope ?? null,
      plannerSessionId: params.plannerSessionId ?? null,
      executorSessionId: params.executorSessionId ?? null,
      assignedSkillSlugs: normalizeAssignedSkillSlugs(params.assignedSkillSlugs),
      workflowDiscipline,
      codeReviewOperation: params.codeReviewOperation ?? null,
      codeReviewContext: params.codeReviewContext ?? null,
      complianceFrameworkKey: params.complianceFrameworkKey ?? null,
      trigger: params.trigger,
      idempotencyKey,
      status: 'running',
      launchPayload: params.launchPayload ?? null,
      startedAt: now,
    };

    const result = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`run-submit:org:${params.orgId}`}, 0))`,
      );
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`run-submit:scope:${params.scopeId}:${workflowDiscipline}`}, 0))`,
      );

      if (idempotencyKey) {
        const [existing] = await tx
          .select()
          .from(runs)
          .where(and(eq(runs.organizationId, params.orgId), eq(runs.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existing) {
          if (!params.replaceFailedIdempotentRun || existing.status !== 'failed') {
            return { run: existing, created: false };
          }

          // Keep the failed Run terminal. Free the scheduler's stable key so
          // this same allowance can create a distinct replacement Run.
          const [retired] = await tx
            .update(runs)
            .set({
              idempotencyKey: `${idempotencyKey}:failed:${existing.id}`,
              updatedAt: now,
            })
            .where(and(
              eq(runs.id, existing.id),
              eq(runs.organizationId, params.orgId),
              eq(runs.idempotencyKey, idempotencyKey),
              eq(runs.status, 'failed'),
            ))
            .returning({ id: runs.id });
          if (!retired) {
            throw new AppError(
              ERROR_CODES.INTERNAL_UNEXPECTED,
              'Failed Run changed while its replacement was being created',
            );
          }
        }
      }

      const [scopeRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(runs)
        .where(
          and(
            eq(runs.organizationId, params.orgId),
            eq(runs.scopeId, params.scopeId),
            eq(runs.workflowDiscipline, workflowDiscipline),
            inArray(runs.status, RUN_ACTIVE_STATUSES),
          ),
        );
      const scopeCount = Number(scopeRow?.count ?? 0);
      if (scopeCount >= this.maxConcurrentRunsPerScope) {
        throw new AppError(
          ERROR_CODES.RESOURCE_LIMIT_REACHED,
          `Scope ${workflowDiscipline} run limit reached (${this.maxConcurrentRunsPerScope} concurrent runs). Wait for an active ${workflowDiscipline} run to finish.`,
        );
      }

      const [run] = idempotencyKey
        ? await tx
            .insert(runs)
            .values(values)
            .onConflictDoNothing({ target: [runs.organizationId, runs.idempotencyKey] })
            .returning()
        : await tx.insert(runs).values(values).returning();

      if (!run && idempotencyKey) {
        const [existing] = await tx
          .select()
          .from(runs)
          .where(and(eq(runs.organizationId, params.orgId), eq(runs.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existing) return { run: existing, created: false };
      }
      if (!run) {
        throw new AppError(ERROR_CODES.INTERNAL_UNEXPECTED, 'Failed to create run');
      }

      await tx.insert(runEvents).values([
        { runId: run.id, type: 'running' },
        { runId: run.id, type: 'run.started' },
      ]);
      return { run, created: true };
    });

    // After the commit, never inside it: the browser answers this event with a
    // refetch, and a refetch that overtakes the commit reads the rows as they
    // were before the insert and caches them. Idempotent replays return
    // `created: false` and are silent — nothing appeared, so nothing is stale.
    if (result.created) {
      publishLiveEvent(params.orgId, {
        kind: 'run.created',
        scopeId: result.run.scopeId,
        runId: result.run.id,
      });
    }
    return result;
  }

  async enforceRunPrerequisites(params: {
    orgId: string;
    scopeId: string;
    goal: string;
    scopeContext: ScopeContext;
    networkActivityRequired?: boolean;
  }): Promise<RunPrerequisiteWarning[]> {
    const { targets } = params.scopeContext;
    const normalizedGoal = normalizeGoal(params.goal);

    let assetsCount = 0;
    if (goalMatchesAnyHint(normalizedGoal, VULNERABILITY_GOAL_HINTS)) {
      const [assetCountRow] = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(assets)
        .where(and(eq(assets.organizationId, params.orgId), eq(assets.scopeId, params.scopeId)));
      assetsCount = Number(assetCountRow?.count ?? 0);
    }

    const evaluation = evaluateRunPrerequisites({
      goal: normalizedGoal,
      scopeArchived: params.scopeContext.archived,
      targets,
      assetsCount,
      networkActivityRequired: params.networkActivityRequired,
    });

    if (evaluation.blockMessage) {
      throw new AppError(
        ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
        evaluation.blockMessage,
        {
          context: {
            scopeId: params.scopeId,
            goal: normalizedGoal,
            totalTargetsCount: targets.length,
            verifiedTargetsCount: targets.filter((target) => target.verified).length,
            assetsCount,
            networkActivityRequired: params.networkActivityRequired ?? true,
          },
        },
      );
    }

    return evaluation.warnings;
  }
}
