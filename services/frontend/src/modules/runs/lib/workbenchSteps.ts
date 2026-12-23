import type { Run, RunPhaseDisplayStatus, RunPhaseSessionEntry } from '@/modules/security-ops/types';
import { isRunAwaitingPlanApproval } from './runState';
import { isTerminalRunStatus } from './runStatus';

/** A part of an assessment that has an agent of its own: the plan, and then each attempt at each phase. */
export interface WorkbenchStep {
  id: string;
  /** What two attempts at the same phase have in common. */
  phase: string;
  label: string;
  status: RunPhaseDisplayStatus;
  /** Null while the phase has not begun. */
  sessionId: string | null;
}

export const workbenchSteps = (run: Run, phases: RunPhaseSessionEntry[]): WorkbenchStep[] => {
  const attempts = new Map<string, number>();
  const steps = phases.map(({ id, phase, label, status, sessionId }): WorkbenchStep => {
    const attempt = (attempts.get(phase) ?? 0) + 1;
    attempts.set(phase, attempt);
    return { id, phase, label: attempt === 1 ? label : `${label}, attempt ${attempt}`, status, sessionId };
  });

  const { plannerSessionId } = run;
  if (!plannerSessionId || steps.some(({ sessionId }) => sessionId === plannerSessionId)) return steps;
  const isPlanned = Boolean(run.executorSessionId)
    || steps.some(({ sessionId }) => sessionId)
    || isRunAwaitingPlanApproval(run);
  return [
    {
      id: 'planning',
      phase: 'planning',
      label: 'Planning',
      status: isPlanned ? 'completed' : isTerminalRunStatus(run.status) ? 'failed' : 'running',
      sessionId: plannerSessionId,
    },
    ...steps,
  ];
};
