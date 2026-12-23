import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useCreateScopedChatSessionMutation,
  useDeleteAssistantChatSessionMutation,
} from '@modules/chat/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { confirmAction } from '@shared/services/confirmAction';

/** The address of one conversation. */
export const useConversationPath = () => {
  const { chat } = useAppPaths();
  return useCallback((sessionId: string) => `${chat}?session=${encodeURIComponent(sessionId)}`, [chat]);
};

/**
 * Starts a conversation with its first message, and opens it. The promise is rejected when the
 * server refuses, for example because no model is connected; `error` then says why.
 */
export const useStartConversation = (scopeId: string | null) => {
  const navigate = useNavigate();
  const pathOf = useConversationPath();
  const { mutateAsync, isPending } = useCreateScopedChatSessionMutation({ syncSessionList: false });
  const [error, setError] = useState<unknown>(null);

  const start = useCallback(async (firstMessage: string) => {
    if (!scopeId) return;
    setError(null);
    try {
      const { sessionId } = await mutateAsync({ scopeId, initialPrompt: firstMessage });
      navigate(pathOf(sessionId));
    } catch (failure) {
      setError(failure);
      throw failure;
    }
  }, [mutateAsync, navigate, pathOf, scopeId]);

  return { start, isStarting: isPending, error };
};

/** Asks, then deletes a conversation. Resolves to whether it is gone. */
export const useDeleteConversation = () => {
  const { mutateAsync } = useDeleteAssistantChatSessionMutation();
  return useCallback(async ({ id, title }: { id: string; title: string }): Promise<boolean> => {
    const isSure = await confirmAction({
      title: 'Delete this conversation?',
      description: `“${title}” is deleted with everything in it. Risks, assets and assessments stay as they are.`,
      confirmLabel: 'Delete conversation',
      variant: 'danger',
    });
    if (!isSure) return false;
    return mutateAsync(id).then(() => true, () => false);
  }, [mutateAsync]);
};
