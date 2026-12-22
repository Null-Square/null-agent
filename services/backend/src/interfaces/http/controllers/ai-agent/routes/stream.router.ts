import { Router, type RequestHandler } from 'express';
import { validate } from '../middleware';
import {
  sessionStreamParamsSchema,
  sessionStreamQueryParamsSchema,
} from '../schemas';
import type { AgentApiServices } from '../types';
import type { AuthenticatedRequest } from '@/shared/middleware/auth.middleware';
import { ensureSessionAccess, ensureSessionExists } from './helpers/sessionAccess';
import { getBlockedMeta, sessionOrigin, sessionUsage } from './helpers/sessionFacts';
import { AppError, toAppError } from '@/shared/errors';
import { SSE_KEEPALIVE_MS } from '@/config/timeouts';
import { ERROR_CODES } from '@null-ai/contracts';
import { deriveSessionEventState } from '@/domains/agent-brain/application/orchestration/utils/sessionStatusEvents';
import type { Message, SessionArtifact, SessionState } from '@/domains/agent-brain/domain/types';
import { redactProviderReasoningMetadata } from '@/domains/agent-brain/domain/reasoning/providerReasoning';
import { resolveRunnerSessionBinding } from '@/domains/security-ops/runners/runnerSession';

export const streamRouter = (services: AgentApiServices): Router => {
  const router = Router();

  const getBlockedReason = (session: SessionState): string | null =>
    session.blockedReason ??
    (typeof session.flags?.blocked_reason === 'string' ? session.flags.blocked_reason : null) ??
    null;

  const isVisibleMessage = (message: Message): boolean =>
    message.metadata?.visibility !== 'internal';

  const toMessageResponse = (message: Message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    toolName: message.toolName,
    toolCallId: message.toolCallId,
    metadata: redactProviderReasoningMetadata(message.metadata),
    status: message.status ?? (typeof message.metadata?.status === 'string' ? message.metadata.status : undefined),
    timestamp: typeof message.timestamp === 'number' ? message.timestamp : Date.now(),
  });

  const toArtifactResponse = (artifact: SessionArtifact) => ({
    id: artifact.id,
    filePath: artifact.filePath,
    originalName: artifact.originalName,
    fileType: artifact.fileType,
    sizeBytes: artifact.sizeBytes,
    createdAt: artifact.createdAt,
    storage: artifact.storage,
    bucket: artifact.bucket,
  });

  const buildBootstrapSnapshot = async (session: SessionState) => {
    const completed = (session.flags?.session as Record<string, unknown> | undefined)?.completed === true;
    const blockedReason = getBlockedReason(session);
    const derivedState = deriveSessionEventState({
      ...session,
      completed,
    });
    const execution = resolveRunnerSessionBinding(session);
    const executionReadModel = await services.sessionStore.getExecutionReadModel(session.id);

    return {
      id: session.id,
      ...executionReadModel,
      ...sessionOrigin(session),
      userId: session.userId,
      title: session.title ?? session.task?.title ?? null,
      status: derivedState.status,
      pause_reason: derivedState.pauseReason,
      interaction_type: derivedState.interactionType,
      blocked_reason: blockedReason,
      blocked_meta: getBlockedMeta(undefined, session),
      pendingApproval: session.pendingApproval ?? null,
      isProcessing: session.stateMachine?.isProcessing() ?? false,
      completed,
      mode: session.mode,
      version: session.version ?? 0,
      createdAt: session.createdAt,
      lastActive: session.lastActive,
      turn: session.turn,
      summary: session.summary,
      report:
        typeof (session as SessionState & { report?: unknown }).report === 'string'
          ? ((session as SessionState & { report?: string }).report ?? undefined)
          : undefined,
      messages: (session.messages ?? [])
        .filter(isVisibleMessage)
        .map(toMessageResponse),
      plan: session.plan ?? [],
      usage: sessionUsage(session),
      artifacts: (session.artifacts ?? []).map(toArtifactResponse),
      liveToolStreams: session.liveToolStreams ?? {},
      timeline: session.timeline ?? [],
      task: session.task ? { id: session.task.id, title: session.task.title } : undefined,
      executionTarget: execution.executionTarget,
      runnerId: execution.runnerId,
      runnerName: execution.runnerName,
    };
  };

  const isResponseClosed = (response: {
    writableEnded: boolean;
    socket?: { destroyed?: boolean } | null;
  }): boolean => {
    if (response.writableEnded) {
      return true;
    }
    const destroyed = (response as { destroyed?: boolean }).destroyed;
    return Boolean(destroyed ?? response.socket?.destroyed);
  };

  const sseHandler: RequestHandler = async (req, res, next) => {
    try {
      const { id: sessionId } = req.params;

      const session = await services.sessionStore.getOrHydrate(sessionId);
      if (!session) {
        throw new AppError(ERROR_CODES.SESSION_NOT_FOUND, 'Session not found', {
          context: { sessionId },
        });
      }

      const authedReq = req as AuthenticatedRequest;
      ensureSessionExists(session, sessionId);
      ensureSessionAccess(session, authedReq);

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.flushHeaders?.();

      try {
        const bootstrapPayload = JSON.stringify(await buildBootstrapSnapshot(session));
        res.write('event: session.bootstrap\n');
        res.write(`data: ${bootstrapPayload}\n\n`);
      } catch (error) {
        const appErr = toAppError(error);
        console.error(`Failed to send bootstrap SSE event for session ${sessionId}:`, appErr);
      }

      const heartbeatInterval = setInterval(() => {
        if (isResponseClosed(res)) {
          clearInterval(heartbeatInterval);
          return;
        }
        res.write('event: ping\n');
        res.write(`data: {"timestamp":"${new Date().toISOString()}"}\n\n`);
      }, SSE_KEEPALIVE_MS);

      const unsubscribe = services.ports.events.subscribe(sessionId, (event) => {
        if (isResponseClosed(res)) {
          return;
        }
        try {
          const payload =
            'data' in event
              ? JSON.stringify(event.data ?? {})
              : JSON.stringify({});
          res.write(`event: ${event.type}\n`);
          res.write(`data: ${payload}\n\n`);
        } catch (error) {
          const appErr = toAppError(error);
          console.error(`Failed to send SSE event for session ${sessionId}:`, appErr);
        }
      });

      // Emit the cached sandbox policy immediately if available so late subscribers see it.
      void services.agentEngine
        .getSandboxPolicy(sessionId)
        .then((policy) => {
          if (!policy) {
            return;
          }
          try {
            const payload = JSON.stringify(policy);
            res.write('event: sandbox_policy\n');
            res.write(`data: ${payload}\n\n`);
          } catch (error) {
            const appErr = toAppError(error);
            console.error(
              `Failed to send initial sandbox policy for session ${sessionId}:`,
              appErr,
            );
          }
        })
        .catch((error) => {
          const appErr = toAppError(error);
          console.error(
            `Failed to fetch sandbox policy for session ${sessionId}:`,
            appErr,
          );
        });

      const cleanup = () => {
        clearInterval(heartbeatInterval);
        unsubscribe();
      };

      req.once('close', cleanup);
      req.once('error', cleanup);
      res.once('close', cleanup);
    } catch (error) {
      next(error);
    }
  };

  router.get(
    '/sessions/:id/stream',
    validate({ params: sessionStreamParamsSchema, query: sessionStreamQueryParamsSchema }),
    sseHandler,
  );

  return router;
};







