import type { AuthenticatedRequest } from '@/shared/middleware/auth.middleware';
import type { SessionState } from '@/domains/agent-brain/domain/types';
import { AppError } from '@/shared/errors';
import { ERROR_CODES } from '@null-ai/contracts';

export const ensureSessionAccess = (session: SessionState, req: AuthenticatedRequest): void => {
  if (session?.userId && req.user?.id && session.userId !== req.user.id) {
    throw new AppError(ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS, 'You do not have access to this session', {
      context: { sessionId: session?.id },
    });
  }
};

export const ensureSessionExists: (
  session: SessionState | undefined,
  sessionId: string,
) => asserts session is SessionState = (session, sessionId) => {
  if (!session) {
    throw new AppError(ERROR_CODES.SESSION_NOT_FOUND, 'Session not found', {
      context: { sessionId },
    });
  }
};
