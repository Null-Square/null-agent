import { useEffect, useMemo, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  CellIcon,
  ListEmptyState,
  PromptRail,
  StackList,
  cn,
  railUtilityClass,
} from '@null-ai/design-tokens/ui';
import {
  useAssistantChatSessionsQuery,
  useDismissSetupRecommendationMutation,
  useMissingTarget,
  useSetupReadinessQuery,
  type SetupReadinessAction,
} from '@modules/chat/api';
import { useConversationPath, useStartConversation } from '@modules/chat/hooks/useConversations';
import { SCOPE_ASSISTANT_TASKS } from '@modules/chat/lib/scopeAssistantTasks';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { ChatComposer } from './ChatComposer';
import { MissingTarget } from './MissingTarget';

/** These two are done on the page of the scope. The assistant itself waits for a verified target. */
const isAboutTargets = ({ id }: SetupReadinessAction): boolean => id === 'add_target' || id === 'verify_target';

/** What this scope still lacks, most important first. */
const useSuggestions = (scopeId: string | null): SetupReadinessAction[] => {
  const { data } = useSetupReadinessQuery(scopeId);
  return useMemo(() => {
    const open = [...(data?.nextBestActions ?? []), ...(data?.recommendations ?? [])]
      .filter(({ id, status }) => id !== 'review_scope' && status !== 'complete');
    return [...new Map(open.map((action) => [action.id, action])).values()]
      .sort((left, right) => (right.priority ?? 0) - (left.priority ?? 0));
  }, [data]);
};

/** Opens the assistant: a tab at the edge of the window, or a button in the top bar of a phone. */
export function AssistantButton({ placement, onOpen }: {
  placement: 'edge' | 'bar';
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const { activeScopeId } = useScope();
  const count = useSuggestions(activeScopeId).length;
  const label = count > 0 ? `Open the assistant, ${count} ${count === 1 ? 'suggestion' : 'suggestions'}` : 'Open the assistant';
  return (
    <button
      type="button"
      aria-label={label}
      title="Assistant"
      onClick={(event) => onOpen(event.currentTarget)}
      className={
        placement === 'bar'
          ? railUtilityClass
          : 'fixed right-0 top-1/2 z-[145] flex h-14 w-8 -translate-y-1/2 items-center justify-center border border-r-0 border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-md:hidden'
      }
    >
      <CellIcon name="chat" size={18} signalColor="currentColor" />
      {count > 0 ? (
        <span
          aria-hidden
          className={cn(
            'absolute flex h-4 min-w-4 items-center justify-center bg-foreground px-1 font-mono text-[10px] font-bold leading-none text-background',
            placement === 'bar' ? 'right-0 top-0' : 'right-0.5 top-0.5',
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

function PanelContent({ onClose }: { onClose: () => void }) {
  const { activeScopeId, scopes } = useScope();
  const scope = scopes.find(({ id }) => id === activeScopeId);
  const navigate = useNavigate();
  const paths = useAppPaths();
  const pathOf = useConversationPath();
  const missingTarget = useMissingTarget(activeScopeId);
  const suggestions = useSuggestions(activeScopeId).filter((action) => !missingTarget || !isAboutTargets(action));
  const { data: conversations = [], isLoading } = useAssistantChatSessionsQuery(activeScopeId, { limit: 5 });
  const { start, isStarting, error } = useStartConversation(activeScopeId);
  const dismiss = useDismissSetupRecommendationMutation();

  const go = (path: string) => {
    onClose();
    navigate(path);
  };
  const ask = async (question: string) => {
    await start(question);
    onClose();
  };
  const askInOneClick = (question: string) => {
    if (!isStarting) ask(question).catch(() => undefined);
  };

  return (
    <>
      <header className="flex h-16 flex-none items-center justify-between gap-4 border-b border-border pl-5 pr-3">
        <div className="min-w-0">
          <Dialog.Title className="text-[15px] font-semibold text-foreground">Assistant</Dialog.Title>
          <Dialog.Description className="truncate text-[13px] text-muted-foreground">
            {scope ? scope.name : 'No scope chosen'}
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <button type="button" className={railUtilityClass} aria-label="Close the assistant">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </Dialog.Close>
      </header>

      {scope ? (
        <>
          <div className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto p-5">
            {suggestions.length > 0 ? (
              <StackList
                label="Suggested next steps"
                rows={suggestions.map((action) => ({
                  key: action.id,
                  title: action.title,
                  subtitle: action.reason ?? action.description,
                  onSelect: () => (isAboutTargets(action) ? go(action.href ?? paths.scopeDetail(scope.id)) : askInOneClick(action.prompt)),
                  actions: action.status !== 'required' && action.dismissible !== false && action.stateSignature ? (
                    <button
                      type="button"
                      aria-label={`Dismiss “${action.title}”`}
                      title="Not now"
                      disabled={dismiss.isPending}
                      onClick={() => dismiss.mutate({
                        scopeId: scope.id,
                        actionId: action.id,
                        stateSignature: action.stateSignature!,
                        surface: 'assistant',
                      })}
                      className="p-1 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  ) : null,
                }))}
              />
            ) : null}

            {conversations.length > 0 || isLoading ? (
              <div>
                <StackList
                  label="Recent conversations"
                  isLoading={isLoading}
                  loadingLabel="Reading your conversations"
                  rows={conversations.map((conversation) => ({
                    key: conversation.id,
                    title: conversation.title?.trim() || 'Untitled conversation',
                    subtitle: <TimeAgo date={new Date(conversation.lastActive ?? conversation.updatedAt).toISOString()} />,
                    onSelect: () => go(pathOf(conversation.id)),
                  }))}
                />
                <Link
                  to={paths.chat}
                  onClick={onClose}
                  className="mt-3 inline-block text-[13px] font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
                >
                  All conversations
                </Link>
              </div>
            ) : null}
          </div>

          <div className="flex-none border-t border-border p-4">
            {missingTarget ? (
              <MissingTarget scopeId={scope.id} hasTarget={missingTarget === 'unverified'} onOpen={onClose} />
            ) : (
              <>
                <PromptRail
                  className="mb-3"
                  label="Ask about this scope"
                  items={SCOPE_ASSISTANT_TASKS.map((task) => ({
                    key: task.id,
                    icon: task.icon,
                    label: task.title,
                    onSelect: () => askInOneClick(task.prompt),
                  }))}
                />
                <ChatComposer
                  scopeId={scope.id}
                  placeholder="Ask about this scope"
                  isSending={isStarting}
                  error={error}
                  onSend={ask}
                />
              </>
            )}
          </div>
        </>
      ) : (
        <ListEmptyState
          icon="scope"
          title="Choose a scope first"
          description="The assistant answers from the targets, risks and assessments of a scope."
          action={<Button onClick={() => go(paths.scopesList)}>Go to scopes</Button>}
        />
      )}
    </>
  );
}

/** The assistant beside the page. It is open while there is a button that opened it, and gives the focus back to it. */
export function AssistantPanel({ opener, onClose }: { opener: HTMLElement | null; onClose: () => void }) {
  const lastOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (opener) lastOpener.current = opener;
  }, [opener]);

  return (
    <Dialog.Root open={Boolean(opener)} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <Dialog.Portal forceMount>
        <AnimatePresence>
          {opener ? (
            <div className="fixed inset-0 z-[190]">
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="absolute inset-0 bg-background/50"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                />
              </Dialog.Overlay>
              <Dialog.Content
                asChild
                forceMount
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  lastOpener.current?.focus();
                }}
              >
                <motion.aside
                  initial={{ x: 32, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: 32, opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="absolute inset-y-0 right-0 flex w-full flex-col overflow-hidden border-l border-border bg-background outline-none sm:w-[420px]"
                >
                  <PanelContent onClose={onClose} />
                </motion.aside>
              </Dialog.Content>
            </div>
          ) : null}
        </AnimatePresence>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
