import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, ListEmptyState, ListSkeleton } from '@null-ai/design-tokens/ui';
import { fetchSessionMessages } from '@modules/sessions/api/sessions';
import { CodeBlock } from '@shared/ui/CodeBlock';
import { formatMoment } from '@shared/lib/formatDay';
import { LoadError } from '@shared/ui/LoadState';
import { Markdown } from '@shared/ui/Markdown';
import { transcriptOf } from '../../lib/transcript';

const clock = (time: number): string =>
  Number.isFinite(time) && time > 0
    ? new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    : '';

/** What one agent wrote and did, step by step. With `only="steps"`, what it wrote stays out. */
export function AgentTranscript({ sessionId, isWorking, only }: { sessionId: string; isWorking: boolean; only?: 'steps' }) {
  const query = useInfiniteQuery({
    queryKey: ['agent-transcript', sessionId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchSessionMessages(sessionId, pageParam),
    getNextPageParam: (page) => page.olderCursor,
    refetchInterval: isWorking ? 5_000 : false,
    staleTime: 0,
  });
  const entries = useMemo(
    () => transcriptOf((query.data?.pages ?? []).flatMap((page) => page.messages))
      .filter(({ kind }) => only !== 'steps' || kind === 'step'),
    [only, query.data],
  );

  if (query.isError && !query.data) {
    return <LoadError subject="what this agent did" error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (query.isLoading) return <ListSkeleton label="Reading what this agent did" rows={3} />;
  if (entries.length === 0) {
    return only === 'steps' ? (
      <p className="text-[13.5px] leading-relaxed text-muted-foreground">This agent ran nothing.</p>
    ) : (
      <ListEmptyState
        icon="chat"
        title={isWorking ? 'Nothing written yet' : 'Nothing was written down'}
        description={isWorking ? 'What this agent does appears here.' : 'This agent left no messages behind.'}
      />
    );
  }

  return (
    <>
      {query.hasNextPage ? (
        <Button variant="outline" size="sm" className="mb-4" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          Show earlier steps
        </Button>
      ) : null}
      <ol className="border-t border-border/60">
        {entries.map((entry) => (
          <li key={entry.id} className="flex gap-4 border-b border-border/60 py-4">
            <span
              className="w-11 flex-none pt-0.5 font-mono text-[12px] tabular-nums text-muted-foreground"
              title={entry.time > 0 ? formatMoment(entry.time) : undefined}
            >
              {clock(entry.time)}
            </span>
            {entry.kind === 'text' ? (
              <Markdown text={entry.text} className="min-w-0 flex-1 text-[13.5px]" />
            ) : (
              <details className="min-w-0 flex-1 text-[13.5px]">
                <summary className="cursor-pointer truncate text-muted-foreground transition-colors hover:text-foreground">
                  <span className="font-semibold text-foreground">{entry.tool}</span>
                  {entry.outcome ? <span className="ml-2 text-foreground">{entry.outcome}</span> : null}
                  <span className="ml-2 font-mono text-[12px]">{entry.subject}</span>
                </summary>
                <CodeBlock code={entry.output} />
              </details>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}
