import { resolveSessionPresentation, type SessionPresentation, type SessionPresentationInput } from '@null-ai/contracts';
import type { Run } from '@/modules/security-ops/types';
import type { ChatSessionSnapshot } from '@/types/chat';
import { queuedReasonLabel } from './queuePresentation';
import { isRunAwaitingPlanApproval } from './runState';
import { isTerminalRunStatus } from './runStatus';

/** How an assessment stands, as far as the assessment and the agent that works on it can tell. */
export interface RunStanding {
  /** What is known of the agent, for the rules it shares with the server. */
  state: SessionPresentationInput;
  presentation: SessionPresentation;
  /** Whether the state of the agent is to be shown, and not the one of the assessment. */
  showsAgent: boolean;
  isPlanning: boolean;
  isAwaitingApproval: boolean;
  /** Whether it makes sense to stop the agent or to let it go on. */
  canBeSteered: boolean;
  /** What keeps it from going on, and what follows from that. */
  notice: { title: string; text: string } | null;
}

const isKnown = (session: ChatSessionSnapshot | undefined): session is ChatSessionSnapshot =>
  Boolean(
    session && (session.status || session.desiredExecution || session.condition
      || session.pause_reason || session.blocked_reason || session.interaction_type),
  );

const noticeFor = (run: Run, presentation: SessionPresentation, reason: unknown): RunStanding['notice'] => {
  if (run.status === 'queued') return { title: 'Waiting to start', text: queuedReasonLabel(run.capacityWaitReason) };
  if (presentation.needsUser) {
    return {
      title: 'The agent cannot go on by itself',
      text: `${typeof reason === 'string' && reason.trim() ? reason.trim() : 'The model gave an error that does not go away by itself.'} Press “Continue” to let it try once more, or write to it in the workbench.`,
    };
  }
  if (presentation.kind === 'recovering') {
    return {
      title: 'Recovering automatically',
      text: `${presentation.systemPauseCauseLabel ?? 'It was interrupted.'} It goes on by itself, and everything it found so far is kept. You do not have to do anything.`,
    };
  }
  switch (presentation.kind) {
    case 'waiting_runner':
      return {
        title: 'The runner is not connected',
        text: `This assessment runs on ${run.runnerName ?? 'its private runner'}. It goes on when that runner is back.`,
      };
    case 'waiting_credits':
      return {
        title: 'Your model has no credit left',
        text: 'Add credit with the provider of the model. The assessment then goes on by itself.',
      };
    case 'waiting_prerequisite':
      return presentation.conditionReason === 'provider_quota_exhausted'
        ? { title: 'The usage limit of your model is reached', text: 'The assessment goes on by itself when the limit is lifted.' }
        : null;
    default:
      return null;
  }
};

/** The state of the agent. Until its session is known, the assessment's own state stands in for it. */
const stateOf = (run: Run, session: ChatSessionSnapshot | undefined): SessionPresentationInput => {
  if (!isKnown(session)) {
    if (run.pauseReason === 'awaiting_user') {
      return { desiredExecution: 'running', condition: 'waiting_prerequisite', conditionReason: 'awaiting_user' };
    }
    return {
      status: ['running', 'paused', 'completed', 'failed'].includes(run.status) ? run.status : undefined,
      pauseReason: run.pauseReason ?? null,
    };
  }
  const state: SessionPresentationInput = {
    desiredExecution: session.desiredExecution,
    condition: session.condition,
    conditionReason: session.conditionReason,
    status: session.status,
    pauseReason: session.pause_reason ?? null,
    blockedReason: session.blocked_reason ?? null,
    blockedMetaCode: session.blocked_meta?.code,
  };
  // While the server puts another agent in the place of one that broke off, only the assessment knows about it.
  const isBeingRepaired = run.status === 'paused' && run.pauseReason === 'system'
    && ['idle', 'completed'].includes(resolveSessionPresentation(state).kind);
  return isBeingRepaired
    ? { desiredExecution: 'running', condition: 'recovering', blockedMetaCode: state.blockedMetaCode }
    : state;
};

export const standingOf = (run: Run, session: ChatSessionSnapshot | undefined): RunStanding => {
  const isTerminal = isTerminalRunStatus(run.status);
  const isAwaitingApproval = isRunAwaitingPlanApproval(run);
  const isPlanning = Boolean(run.plannerSessionId) && !run.executorSessionId && run.status === 'running';
  const state = stateOf(run, session);
  const presentation = resolveSessionPresentation(state);

  return {
    state,
    presentation,
    // The assessment knows best how it ended or what it waits for. In between, its agent does.
    showsAgent: isKnown(session) && !isTerminal && !isAwaitingApproval && run.status !== 'queued',
    isPlanning,
    isAwaitingApproval,
    canBeSteered: !isTerminal && !isAwaitingApproval && !(isPlanning && Boolean(run.plan?.trim())),
    notice: isTerminal || isAwaitingApproval ? null : noticeFor(run, presentation, session?.blocked_meta?.userMessage),
  };
};
