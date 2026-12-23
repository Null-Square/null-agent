import { deriveRunDisplayState, type RunDisplayState } from '@/domains/security-ops/runs/RunService';

type RunLike = {
  sessionId?: string | null;
  goal: string;
  status: string;
  executorSessionId?: string | null;
  plan?: string | null;
};

type RunUiFlags = Pick<RunDisplayState, 'status' | 'pauseReason' | 'interactionType' | 'awaitingPlanApproval'> & {
  activeSessionId: string | null;
};

/** A run as the web app sees it: without what it was started with, and with the state a person reads. */
export const withRunUiFlags = <TRun extends RunLike>(
  run: TRun,
): Omit<TRun, 'missionEnvelope' | 'launchPayload' | keyof RunUiFlags> & RunUiFlags => {
  const {
    missionEnvelope: _missionEnvelope,
    launchPayload: _launchPayload,
    ...publicRun
  } = run as TRun & { missionEnvelope?: unknown; launchPayload?: unknown };
  const { status, pauseReason, interactionType, awaitingPlanApproval } = deriveRunDisplayState({
    goal: run.goal,
    status: run.status,
    executorSessionId: run.executorSessionId ?? null,
    plan: run.plan ?? null,
  });
  const flags: RunUiFlags = {
    activeSessionId: run.sessionId ?? null,
    status,
    pauseReason,
    interactionType,
    awaitingPlanApproval,
  };
  return { ...(publicRun as Omit<TRun, 'missionEnvelope' | 'launchPayload' | keyof RunUiFlags>), ...flags };
};
