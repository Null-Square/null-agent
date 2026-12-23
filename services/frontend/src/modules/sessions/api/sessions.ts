import { useQuery, type Query } from '@tanstack/react-query';
import { api } from '@shared/api';
import type { ChatSessionMeta, ChatSessionSnapshot } from '@/types/chat';
import { ApiError, ERROR_CODES, shouldRetry, unwrap } from '@shared/lib/apiError';
import { validateSession, validateSessions } from '@shared/lib/validators';

type SessionsQueryOptions = {
  enabled?: boolean;
};

export const useSessionsQuery = (options?: SessionsQueryOptions) =>
  useQuery<ChatSessionMeta[]>({
    queryKey: ['ai-agent-sessions'],
    enabled: options?.enabled ?? true,
    queryFn: async () => {
      const data = await unwrap(api.GET('/api/ai-agent/sessions'));
      if (!Array.isArray(data?.sessions)) return [];
      return validateSessions(data.sessions);
    },
    staleTime: 3_000, // Consider data stale after 3 seconds
    refetchInterval: 30_000, // Poll every 30 seconds (fallback - SSE provides real-time updates)
    refetchIntervalInBackground: false, // Don't poll when tab is hidden
    refetchOnWindowFocus: true, // Refetch when user returns to tab
    retry: (failureCount, error) => {
      if (!shouldRetry(error)) return false;
      return failureCount < 2;
    },
  });

type RefetchInterval<T> = number | false | ((query: Query<T>) => number | false | undefined);
type SessionQueryOptions<T> = {
  enabled?: boolean;
  refetchInterval?: RefetchInterval<T>;
  staleTime?: number;
  refetchOnMount?: boolean | 'always';
};

export const useSessionDetailsQuery = (
  sessionId: string | undefined,
  options?: SessionQueryOptions<ChatSessionSnapshot>,
) =>
{
  return useQuery<ChatSessionSnapshot>({
    queryKey: ['ai-agent-session', sessionId],
    enabled: options?.enabled ?? !!sessionId,
    queryFn: async () => {
      const data = await unwrap(api.GET('/api/ai-agent/sessions/{sessionId}', {
        params: { path: { sessionId: sessionId! } },
      }));
      if (!data?.session) throw new ApiError(ERROR_CODES.SESSION_NOT_FOUND, 'This session is not here.');
      const session = validateSession(data.session);
      return session;
    },
    staleTime: options?.staleTime ?? 5000, // Reduced from 30s to 5s for better responsiveness
    refetchOnMount: options?.refetchOnMount,
    refetchOnWindowFocus: true,
    refetchInterval: options?.refetchInterval,
    retry: (failureCount, error) => {
      // Don't retry on rate limit or client errors
      if (!shouldRetry(error)) return false;
      return failureCount < 2;
    },
  });
};

/** One page of what was said in a session: the latest messages, or those before a cursor. */
export const fetchSessionMessages = async (sessionId: string, olderThan?: string) => {
  const data = await unwrap(api.GET('/api/ai-agent/sessions/{sessionId}/messages', {
    params: { path: { sessionId }, query: { limit: '200', cursor: olderThan, direction: 'backward' } },
  }));
  return {
    messages: data?.messages ?? [],
    olderCursor: data?.pagination?.hasMore ? data.pagination.cursor : undefined,
  };
};
