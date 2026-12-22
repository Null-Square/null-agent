import { cn } from '@null-ai/design-tokens/ui';
import type { PlanItem, PlanItemStatus } from '@/types/chat';
import { useAIChat } from '@modules/chat/model/AIChatContext';
import { useTick } from '@shared/hooks/useTick';
import { formatDuration } from '../../lib/duration';

const STATES: Record<PlanItemStatus, { label: string; mark: string }> = {
  completed: { label: 'Done', mark: 'bg-success' },
  running: { label: 'In progress', mark: 'bg-primary' },
  pending: { label: 'Not started', mark: 'bg-border-strong' },
  blocked: { label: 'Blocked', mark: 'bg-warning' },
  error: { label: 'Failed', mark: 'bg-destructive' },
};

const iso = (time: number | undefined) => (time ? new Date(time).toISOString() : undefined);
const took = ({ status, startedAt, completedAt }: PlanItem): string | null => {
  if (status === 'running') return formatDuration(iso(startedAt));
  return completedAt ? formatDuration(iso(startedAt), iso(completedAt)) : null;
};

/** The steps the agent set itself, and how far it is. */
export function PlanPanel({ isOver }: { isOver: boolean }) {
  const { plan } = useAIChat();
  useTick(30_000, plan.some(({ status }) => status === 'running'));
  const done = plan.filter(({ status }) => status === 'completed').length;

  return (
    <div className="custom-scrollbar h-full overflow-y-auto px-5 py-4 text-[13.5px]">
      {plan.length === 0 ? (
        <p className="leading-relaxed text-muted-foreground">
          {isOver ? 'This agent set itself no steps.' : 'There are no steps yet. The agent sets them when it starts to work.'}
        </p>
      ) : (
        <>
          <p className="text-muted-foreground">{done} of {plan.length} {plan.length === 1 ? 'step' : 'steps'} done</p>
          <ol className="mt-2">
            {plan.map((item) => {
              const { label, mark } = STATES[item.status];
              const time = took(item);
              const note = [item.blockedReason, item.notes].filter(Boolean).join('\n\n');
              return (
                <li key={item.id} className="flex gap-3 border-b border-border/60 py-3 last:border-b-0">
                  <span aria-hidden className={cn('mt-[7px] h-[7px] w-[7px] flex-none', mark, item.status === 'running' && 'ns-blink')} />
                  <div className="min-w-0 flex-1">
                    <div className={cn('break-words font-medium', item.status === 'pending' ? 'text-muted-foreground' : 'text-foreground')}>{item.title}</div>
                    <div className="mt-0.5 text-[12.5px] text-muted-foreground">{label}{time ? `, ${time}` : ''}</div>
                    {note ? (
                      <details className="mt-1 text-[12.5px] text-muted-foreground">
                        <summary className="cursor-pointer transition-colors hover:text-foreground">Notes</summary>
                        <p className="mt-1.5 whitespace-pre-wrap break-words leading-relaxed">{note}</p>
                      </details>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
