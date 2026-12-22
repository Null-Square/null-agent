import { useCallback } from 'react';
import type { MutableRefObject } from 'react';
import type { AIChatMessageInput, ChatSessionMeta } from '@/types/chat';
import { messageActions, sessionActions } from '@modules/chat/store/actions';
import type { Dispatch } from '@modules/chat/store/store';
import { useQueryClient } from '@tanstack/react-query';
import { authenticatedFetch } from '@shared/api';
import { describeError } from '@shared/lib/apiError';
import {
  resolveSessionPresentation,
  type DesiredSessionExecution,
  type SessionExecutionCondition,
} from '@null-ai/contracts';

export interface SessionLifecycleParams {
  currentSessionId: string;
  dispatch: Dispatch;
  connectStream: (sessionId: string) => void;
  isAborting: boolean;
  addMessage: (message: AIChatMessageInput) => string;
  pendingUserMessagesRef: MutableRefObject<Array<{ tempId: string; content: string }>>;
  pushToast: (message: string) => void;
  generateId: () => string;
  syncSessionList?: boolean;
}

type ExecutionMutationResponse = {
  desiredExecution: DesiredSessionExecution;
  condition: SessionExecutionCondition;
  conditionReason?: string | null;
  blocked_reason?: string | null;
};

/** Sending a message to an agent, and stopping it. */
export const useSessionLifecycle = ({
  currentSessionId,
  dispatch,
  connectStream,
  isAborting,
  addMessage,
  pendingUserMessagesRef,
  pushToast,
  generateId,
  syncSessionList = true,
}: SessionLifecycleParams) => {
  const queryClient = useQueryClient();

  const refresh = useCallback((sessionId: string) => {
    const keys = [
      ['ai-agent-session', sessionId],
      ...(syncSessionList ? [['ai-agent-sessions']] : []),
      ['runs'],
      ['run'],
    ];
    keys.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
  }, [queryClient, syncSessionList]);

  /** The server's answer says how the session stands now. */
  const applyAnswer = useCallback((sessionId: string, answer: ExecutionMutationResponse | undefined) => {
    if (answer?.desiredExecution && answer.condition) {
      const presentation = resolveSessionPresentation(answer);
      const state = {
        desiredExecution: answer.desiredExecution,
        condition: answer.condition,
        conditionReason: answer.conditionReason ?? null,
        status: presentation.status,
        blocked_reason: answer.blocked_reason ?? null,
        pause_reason: presentation.pauseReason,
        interaction_type: 'none' as const,
      };
      dispatch(sessionActions.setSessionStatus(state.status));
      dispatch(sessionActions.setPauseMeta(state.pause_reason, 'none', state.blocked_reason));
      queryClient.setQueryData<ChatSessionMeta | undefined>(
        ['ai-agent-session', sessionId],
        (old) => (old ? { ...old, ...state } : old),
      );
      if (syncSessionList) {
        queryClient.setQueryData<ChatSessionMeta[]>(
          ['ai-agent-sessions'],
          (old) => old?.map((entry) => (entry.id === sessionId ? { ...entry, ...state } : entry)),
        );
      }
    }
    refresh(sessionId);
  }, [dispatch, queryClient, refresh, syncSessionList]);

  /** Rejects when the message was not taken. It then leaves the conversation again. */
  const sendPrompt = useCallback(async (prompt: string): Promise<void> => {
    const content = prompt.trim();
    if (!content || !currentSessionId) return;

    connectStream(currentSessionId);
    const tempId = addMessage({ id: generateId(), role: 'user', content, timestamp: new Date(), status: 'sending' });
    pendingUserMessagesRef.current = [...pendingUserMessagesRef.current, { tempId, content }];
    const isNoLongerPending = () => {
      pendingUserMessagesRef.current = pendingUserMessagesRef.current.filter((message) => message.tempId !== tempId);
    };
    dispatch(sessionActions.setLoading(true));

    try {
      const answer = await authenticatedFetch<ExecutionMutationResponse>(
        `/api/ai-agent/sessions/${currentSessionId}/message`,
        { method: 'POST', body: JSON.stringify({ text: content }) },
      );
      isNoLongerPending();
      dispatch(messageActions.updateMessageStatus(tempId, 'sent'));
      applyAnswer(currentSessionId, answer);
    } catch (error) {
      isNoLongerPending();
      dispatch(messageActions.removeMessage(tempId));
      dispatch(sessionActions.setLoading(false));
      refresh(currentSessionId);
      throw error;
    }
  }, [addMessage, applyAnswer, connectStream, currentSessionId, dispatch, generateId, pendingUserMessagesRef, refresh]);

  const abortTurn = useCallback(async (): Promise<void> => {
    if (!currentSessionId || isAborting) return;
    dispatch(sessionActions.setAborting(true));
    try {
      const answer = await authenticatedFetch<ExecutionMutationResponse>(
        `/api/ai-agent/sessions/${currentSessionId}/stop`,
        { method: 'POST' },
      );
      dispatch(sessionActions.setLoading(false));
      applyAnswer(currentSessionId, answer);
    } catch (error) {
      pushToast(`Could not stop the agent. ${describeError(error)}`);
    } finally {
      dispatch(sessionActions.setAborting(false));
    }
  }, [applyAnswer, currentSessionId, dispatch, isAborting, pushToast]);

  return { sendPrompt, abortTurn };
};
