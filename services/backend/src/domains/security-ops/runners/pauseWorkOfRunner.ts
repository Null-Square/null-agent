import type { SessionStore } from '@/domains/agent-brain/application/core/SessionStore';
import {
  deriveSessionStatusForEvent,
  emitSessionStatusEvent,
} from '@/domains/agent-brain/application/orchestration/utils/sessionStatusEvents';
import type { SessionTraceRecorder } from '@/domains/agent-brain/infrastructure/telemetry';
import type { SessionEventPublisher } from '@/domains/agent-brain/ports';
import { logger } from '@/shared/logger';
import { resolveRunnerSessionBinding } from './runnerSession';

/** How long an agent waits before it looks for its runner again (SystemRecoveryWorker). */
export const RUNNER_RECHECK_MS = 15_000;

const WAITING_FOR_RUNNER = 'runner_unavailable';

/**
 * A runner that left takes no commands, and the answers to its last ones are lost. The agents that
 * are working on it stop at once and wait for it. An agent between two turns finds out by itself
 * (PreTurnChecks). SystemRecoveryWorker lets all of them go on when the runner is back.
 */
export const pauseWorkOfRunner = async (
  deps: { sessionStore: SessionStore; events: SessionEventPublisher; traceRecorder?: SessionTraceRecorder },
  runnerId: string,
): Promise<void> => {
  const leftAt = new Date();
  const working = deps.sessionStore
    .sessionsInTurn()
    .filter((session) => !session.blockedReason && resolveRunnerSessionBinding(session).runnerId === runnerId);

  for (const session of working) {
    const previousStatus = deriveSessionStatusForEvent(session);
    const blockedMeta = { reason: WAITING_FOR_RUNNER, runnerId, since: leftAt.toISOString() };
    try {
      await deps.sessionStore.recordExecutionDeferredAsync(
        session.id,
        WAITING_FOR_RUNNER,
        new Date(leftAt.getTime() + RUNNER_RECHECK_MS),
        `runner-left:${runnerId}:${leftAt.getTime()}`,
        undefined,
        { reason: WAITING_FOR_RUNNER, meta: blockedMeta },
      );
      session.blockedReason = WAITING_FOR_RUNNER;
      session.blockedMeta = blockedMeta;
      await deps.sessionStore.setAsync(session.id, session, 'runner.disconnected');
    } catch (error) {
      logger.warn({ err: error, runnerId, sessionId: session.id }, '[runners] Could not note that a session waits for its runner');
    }
    await deps.sessionStore.abortCurrentTurnAsync(session.id, WAITING_FOR_RUNNER);
    emitSessionStatusEvent(
      deps.events,
      deps.sessionStore.get(session.id) ?? session,
      previousStatus,
      'runner.unavailable',
      deps.traceRecorder,
    );
  }
};
