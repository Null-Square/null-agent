import { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { resolveSessionPresentation } from '@null-ai/contracts';
import { Button, DetailBackLink } from '@null-ai/design-tokens/ui';
import type { ChatSessionSnapshot } from '@/types/chat';
import { useAssistantChatSessionsQuery, useMissingTarget } from '@modules/chat/api';
import { useDeleteConversation } from '@modules/chat/hooks/useConversations';
import AIChatProvider, { useAIChat } from '@modules/chat/model/AIChatContext';
import { canAcceptInput, useSessionDetailsQuery } from '@modules/sessions';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { RecordPlaceholder } from '@shared/ui/LoadState';
import { ChangeRequest } from './ChangeRequest';
import { ChatComposer } from './ChatComposer';
import ChatStreamTerminal from './ChatStreamTerminal';
import { MissingTarget } from './MissingTarget';
import { RenameConversation } from './RenameConversation';

/** What keeps the assistant from going on, when something does. */
const noticeFor = (presentation: ReturnType<typeof resolveSessionPresentation>, reason: unknown): string | null => {
  switch (presentation.kind) {
    case 'stopped':
      return 'Stopped. Write a message to go on.';
    case 'recovering':
      return 'Something went wrong. It is trying again on its own.';
    case 'waiting_approval':
      return 'It goes on when you have approved or denied the change above.';
    case 'waiting_credits':
    case 'waiting_runner':
      return `${presentation.label}. It goes on by itself.`;
    case 'waiting_prerequisite':
      return presentation.needsUser
        ? `${typeof reason === 'string' && reason.trim() ? reason.trim() : 'The model could not answer.'} Write a message to try again.`
        : `${presentation.label}. It goes on by itself.`;
    default:
      return null;
  }
};

function Conversation({ id, scopeId, title, blockedBy }: {
  id: string;
  scopeId: string | null;
  title: string;
  /** The words of the server for what went wrong last. */
  blockedBy: unknown;
}) {
  const chat = useAIChat();
  const { scopes } = useScope();
  const scope = scopes.find((entry) => entry.id === scopeId);
  const paths = useAppPaths();
  const navigate = useNavigate();
  const missingTarget = useMissingTarget(scopeId);
  const deleteConversation = useDeleteConversation();
  const [isRenaming, setIsRenaming] = useState(false);
  const [sendError, setSendError] = useState<unknown>(null);

  const state = {
    desiredExecution: chat.desiredExecution,
    condition: chat.condition,
    conditionReason: chat.conditionReason,
    status: chat.sessionStatus,
    pauseReason: chat.pauseReason,
    blockedReason: chat.blockedReason,
  };
  const presentation = resolveSessionPresentation(state);
  const isWorking = chat.isLoading || presentation.condition === 'executing' || presentation.condition === 'recovering';
  const notice = noticeFor(presentation, blockedBy);

  const send = async (text: string) => {
    setSendError(null);
    try {
      await chat.sendPrompt(text);
    } catch (error) {
      setSendError(error);
      throw error;
    }
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col bg-background md:h-dvh">
      <header className="flex flex-none items-center gap-4 border-b border-border px-4 py-3 sm:px-6">
        <DetailBackLink label={<span className="max-sm:sr-only">Assistant</span>} onClick={() => navigate(paths.chat)} />
        <div className="min-w-0 flex-1 border-l border-border pl-4">
          <h1 className="truncate text-[15px] font-semibold text-foreground" title={title}>{title}</h1>
          {scope ? <p className="truncate text-[13px] text-muted-foreground">{scope.name}</p> : null}
        </div>
        <div className="flex flex-none items-center">
          <Button variant="ghost" size="icon" aria-label="Rename this conversation" title="Rename" onClick={() => setIsRenaming(true)}>
            <Pencil className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete this conversation"
            title="Delete"
            onClick={() => void deleteConversation({ id, title }).then((isGone) => { if (isGone) navigate(paths.chat, { replace: true }); })}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1">
        <ChatStreamTerminal showUserMessages variant="clean" scopeLabel={scope?.name ?? null} />
      </div>

      <div className="flex-none px-4 pb-4 sm:px-6 sm:pb-6">
        <div className="mx-auto w-full max-w-3xl space-y-3">
          {chat.pendingApproval ? (
            <ChangeRequest
              key={chat.pendingApproval.actionId}
              request={chat.pendingApproval}
              onApprove={chat.approvePendingAction}
              onDeny={chat.denyPendingAction}
            />
          ) : null}
          {missingTarget && scopeId ? (
            <MissingTarget scopeId={scopeId} hasTarget={missingTarget === 'unverified'} />
          ) : (
            <>
              {notice ? <p role="status" className="text-[13px] text-muted-foreground">{notice}</p> : null}
              <ChatComposer
                scopeId={scopeId}
                placeholder="Write a message"
                autoFocus
                canSend={canAcceptInput(state)}
                onSend={send}
                error={sendError}
                onStop={isWorking ? () => void chat.abortTurn() : undefined}
                isStopping={chat.isAborting}
              />
            </>
          )}
        </div>
      </div>
      {isRenaming ? <RenameConversation conversation={{ id, title }} onClose={() => setIsRenaming(false)} /> : null}
    </div>
  );
}

const firstQuestion = (session: ChatSessionSnapshot): string | undefined =>
  session.messages?.find(({ role }) => role === 'user')?.content?.trim();

/** One conversation with the assistant. */
export function ConversationPage({ sessionId }: { sessionId: string }) {
  const paths = useAppPaths();
  const navigate = useNavigate();
  const { activeScopeId } = useScope();
  const query = useSessionDetailsQuery(sessionId);
  const session = query.data;
  const scopeId = session?.scopeId ?? null;
  // The list names a conversation that nobody has named yet after its first question.
  const { data: conversations } = useAssistantChatSessionsQuery(scopeId, { limit: 200 });
  const title = session?.title?.trim()
    || conversations?.find(({ id }) => id === sessionId)?.title?.trim()
    || (session && firstQuestion(session))
    || 'New conversation';
  usePageTitle(session ? title : null);

  // Choosing another scope leaves the conversation, as it belongs to the one before.
  const openedIn = useRef(activeScopeId);
  useEffect(() => {
    if (openedIn.current && activeScopeId && openedIn.current !== activeScopeId) navigate(paths.chat, { replace: true });
    openedIn.current = activeScopeId;
  }, [activeScopeId, navigate, paths.chat]);

  if (!session) {
    return (
      <RecordPlaceholder
        kind="conversation"
        icon="chat"
        backLink={<DetailBackLink label="Assistant" onClick={() => navigate(paths.chat)} />}
        query={query}
      />
    );
  }
  // What an agent wrote during an assessment is shown there. Nobody answers it here.
  if (session.runId) return <Navigate to={`${paths.runWorkbench(session.runId)}?session=${sessionId}`} replace />;

  return (
    <AIChatProvider sessionId={sessionId} syncSessionList={false}>
      <Conversation id={sessionId} scopeId={scopeId} title={title} blockedBy={session.blocked_meta?.userMessage} />
    </AIChatProvider>
  );
}
