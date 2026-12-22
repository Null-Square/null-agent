import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Button,
  IconButton,
  ListEmptyState,
  ListPageShell,
  ListSkeleton,
  PromptRail,
  RecordTable,
} from '@null-ai/design-tokens/ui';
import type { AssistantChatSessionMeta } from '@/types/chat';
import { useAssistantChatSessionsQuery, useMissingTarget } from '@modules/chat/api';
import { useConversationPath, useDeleteConversation, useStartConversation } from '@modules/chat/hooks/useConversations';
import { SCOPE_ASSISTANT_TASKS } from '@modules/chat/lib/scopeAssistantTasks';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { LoadError } from '@shared/ui/LoadState';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { ChatComposer } from './ChatComposer';
import { MissingTarget } from './MissingTarget';
import { RenameConversation } from './RenameConversation';

const nameOf = (conversation: AssistantChatSessionMeta): string => conversation.title?.trim() || 'Untitled conversation';

/** Where a conversation with the assistant begins, and where the earlier ones are. */
export function AssistantPage() {
  const { activeScopeId, scopes, isLoading: isLoadingScopes } = useScope();
  const scope = scopes.find(({ id }) => id === activeScopeId);
  const paths = useAppPaths();
  const navigate = useNavigate();
  const pathOf = useConversationPath();
  const [searchParams] = useSearchParams();
  const missingTarget = useMissingTarget(activeScopeId);
  const conversations = useAssistantChatSessionsQuery(activeScopeId, { limit: 200 });
  const { start, isStarting, error } = useStartConversation(activeScopeId);
  const deleteConversation = useDeleteConversation();
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);

  if (!scope) {
    return (
      <ListPageShell title="Assistant">
        {isLoadingScopes ? (
          <ListSkeleton label="Reading your scopes" rows={3} />
        ) : (
          <ListEmptyState
            icon="scope"
            title="The assistant needs a scope"
            description="It answers from the targets, risks and assessments of a scope. Create one first."
            action={<Button asChild><Link to={paths.scopesList}>Go to scopes</Link></Button>}
          />
        )}
      </ListPageShell>
    );
  }

  const rows = conversations.data ?? [];

  return (
    <ListPageShell
      title="Assistant"
      subtitle={`It reads the risks, assets and assessments of “${scope.name}”, explains them and suggests what to do next. It changes nothing without your approval.`}
    >
      <div className="max-w-4xl">
        {missingTarget ? (
          <MissingTarget scopeId={scope.id} hasTarget={missingTarget === 'unverified'} />
        ) : (
          <>
            {/* A link may fill in the question. It is never sent by itself: that would start work, and cost, for whoever opens the link. */}
            <ChatComposer
              key={scope.id}
              scopeId={scope.id}
              placeholder="Ask about this scope"
              initialText={searchParams.get('prompt')?.trim() ?? ''}
              rows={3}
              autoFocus
              isSending={isStarting}
              error={error}
              onSend={start}
            />
            <PromptRail
              className="mt-6"
              label="Or ask"
              items={SCOPE_ASSISTANT_TASKS.map((task) => ({
                key: task.id,
                icon: task.icon,
                label: task.title,
                onSelect: () => { if (!isStarting) start(task.prompt).catch(() => undefined); },
              }))}
            />
          </>
        )}
      </div>

      <section className="mt-12" aria-labelledby="conversations">
        <h2 id="conversations" className="mb-2 text-lg font-bold tracking-[-0.02em]">Conversations</h2>
        {conversations.error && rows.length === 0 ? (
          <LoadError subject="your conversations" error={conversations.error} onRetry={() => void conversations.refetch()} />
        ) : conversations.isLoading ? (
          <ListSkeleton label="Reading your conversations" rows={3} />
        ) : rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">There are none in this scope yet.</p>
        ) : (
          <RecordTable
            rows={rows}
            getRowKey={({ id }) => id}
            titleHeader="Conversation"
            title={nameOf}
            rowActionLabel={(conversation) => `Open ${nameOf(conversation)}`}
            onRowClick={({ id }) => navigate(pathOf(id))}
            columns={[{
              key: 'last',
              header: 'Last message',
              width: '190px',
              showOnMobile: true,
              render: ({ lastActive, updatedAt }) => <TimeAgo date={new Date(lastActive ?? updatedAt).toISOString()} />,
            }]}
            actions={(conversation) => (
              <>
                <IconButton
                  aria-label={`Rename ${nameOf(conversation)}`}
                  title="Rename"
                  onClick={() => setRenaming({ id: conversation.id, title: nameOf(conversation) })}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden />
                </IconButton>
                <IconButton
                  aria-label={`Delete ${nameOf(conversation)}`}
                  title="Delete"
                  onClick={() => void deleteConversation({ id: conversation.id, title: nameOf(conversation) })}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </IconButton>
              </>
            )}
          />
        )}
      </section>
      {renaming ? <RenameConversation conversation={renaming} onClose={() => setRenaming(null)} /> : null}
    </ListPageShell>
  );
}
