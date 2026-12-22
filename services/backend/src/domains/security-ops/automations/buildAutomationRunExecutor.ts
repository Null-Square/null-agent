import type { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import {
  DEFAULT_PLANNER_TOOL_POLICY,
  type StartRunService,
} from '@/domains/security-ops/runs/StartRunService';
import { AppError, ERROR_CODES } from '@/shared/errors';
import type { AutomationRunExecutor } from './AutomationService';

type RunExecutorDeps = {
  startRunService: StartRunService;
  scopeService: ScopeService;
  allowExecution?: boolean;
};

export const createAutomationRunExecutor = (deps: RunExecutorDeps): AutomationRunExecutor =>
  async ({
    orgId,
    userId,
    scopeId,
    goal,
    modelId,
    modelCategory,
    workflowDiscipline,
    complianceFrameworkKey,
    trigger,
    vars,
    executionSelection,
  }) => {
    if (deps.allowExecution === false) {
      throw new AppError(ERROR_CODES.INTERNAL_CONFIGURATION, 'Run execution is not available on this node');
    }

    const normalizedGoal = goal.trim();
    if (!normalizedGoal) {
      throw new AppError(ERROR_CODES.VALIDATION_MISSING_REQUIRED, 'goal is required');
    }

    await deps.scopeService.getById(orgId, scopeId);
    // Nobody watches an assessment that starts on a schedule or by an event, so its plan goes on by
    // itself. "Run now" is pressed by a person, and the plan waits for their approval.
    const autoApproveOnPlanning = trigger !== 'manual';

    const startResult = await deps.startRunService.startPlannerRun({
      orgId,
      userId,
      scopeId,
      goal: normalizedGoal,
      modelId: modelId ?? undefined,
      modelCategory: modelCategory ?? undefined,
      trigger,
      vars: vars ?? {},
      toolPolicy: DEFAULT_PLANNER_TOOL_POLICY,
      idempotency: 'disabled',
      workflowDiscipline,
      complianceFrameworkKey,
      securityOpsFlags: {
        automationTriggered: true,
      },
      autoApproveOnPlanning,
      executionSelection,
    });

    return {
      run: {
        id: startResult.run.id,
        displayId: startResult.run.displayId,
        status: startResult.run.status,
        scopeId: startResult.run.scopeId,
        goal: startResult.run.goal ?? normalizedGoal,
        createdAt: startResult.run.createdAt,
      },
      sessionId: startResult.sessionId,
      warnings: startResult.warnings,
    };
  };
