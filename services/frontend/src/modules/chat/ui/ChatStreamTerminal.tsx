import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { CellIcon, type CellIconName } from '@null-ai/design-tokens/ui';
import { useAIChat } from '@modules/chat/model/AIChatContext';
import { currentWork } from '@modules/chat/lib/currentWork';
import type { ActivityEntry, AIChatMessage } from '@/types/chat';
import { cn } from '@shared/lib/utils';
import { Markdown } from '@shared/ui/Markdown';

type StreamVariant = 'terminal' | 'clean';

const formatTime = (time: number | Date): string =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

const shorten = (text: string, maxLength = 220): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= maxLength ? line : `${line.slice(0, maxLength - 1)}…`;
};

/** Leaves out what is not for the reader: empty messages, notes between agents, the same text twice in a row. */
const readable = (messages: AIChatMessage[], showUserMessages: boolean): AIChatMessage[] => {
  const result: AIChatMessage[] = [];
  for (const message of messages) {
    if (message.metadata?.visibility === 'internal') continue;
    if (message.role !== 'assistant' && message.role !== 'user' && message.role !== 'system') continue;
    if (message.role === 'user' && !showUserMessages) continue;
    const content = (message.content || '').trim();
    if (message.role === 'assistant' && !content) continue;

    const previous = result[result.length - 1];
    if (previous?.role === message.role && previous.content === content) result.pop();
    // The same object where nothing changed, so that only new text is drawn again.
    result.push(content === message.content ? message : { ...message, content });
  }
  return result;
};

/** One entry of the conversation: whose it is, when, and what it says. */
function Entry({ icon, name, time, note, tone, children }: {
  icon: CellIconName;
  name: string;
  time?: string;
  note?: ReactNode;
  tone?: 'warning' | 'quiet';
  children: ReactNode;
}) {
  return (
    <article className="flex gap-4 py-5 first:pt-0">
      <CellIcon name={icon} size={22} className={cn('mt-px flex-none select-none', tone === 'quiet' ? 'text-muted-foreground' : 'text-foreground')} />
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5 text-[12.5px] text-muted-foreground">
          <span className={cn('font-semibold', tone === 'warning' ? 'text-destructive' : 'text-foreground')}>{name}</span>
          {time ? <span className="font-mono tabular-nums">{time}</span> : null}
          {note}
        </div>
        {children}
      </div>
    </article>
  );
}

const MessageEntry = memo(function MessageEntry({ message, compact }: { message: AIChatMessage; compact: boolean }) {
  const time = formatTime(message.timestamp);
  const plainText = cn('whitespace-pre-wrap break-words leading-[1.7] text-foreground', compact ? 'text-[13.5px]' : 'text-[14.5px]');

  if (message.role === 'user') {
    return (
      <Entry
        icon="members"
        name="You"
        time={time}
        tone="quiet"
        note={message.status === 'error'
          ? <span className="font-medium text-destructive">Not sent</span>
          : message.status === 'sending' ? <span>Sending</span> : null}
      >
        <div className={plainText}>{message.content}</div>
      </Entry>
    );
  }

  if (message.role === 'assistant') {
    return (
      <Entry icon="chat" name="Null" time={time}>
        <Markdown text={message.content} className={compact ? 'text-[13.5px]' : undefined} />
      </Entry>
    );
  }

  return (
    <Entry icon="threat" name="Notice" time={time} tone="warning">
      <div className={plainText}>{message.content}</div>
    </Entry>
  );
});

/** The events of a phase that kept no messages. */
function PhaseEvents({ events }: { events: ActivityEntry[] }) {
  return (
    <div>
      <p className="mb-5 max-w-[70ch] text-[13.5px] leading-relaxed text-muted-foreground">
        No messages were kept from this phase. These are the events that were recorded in it.
      </p>
      <ol className="border-t border-border/60">
        {events.map((event) => (
          <li key={event.id} className="flex gap-4 border-b border-border/60 py-3">
            <span className="flex-none pt-px font-mono text-[12px] tabular-nums text-muted-foreground">{formatTime(event.ts)}</span>
            <div className="min-w-0">
              <div className={cn('break-words text-[13.5px] font-medium', event.status === 'error' ? 'text-destructive' : 'text-foreground')}>
                {event.title}
              </div>
              {event.detail ? <div className="mt-1 break-words text-[13px] leading-relaxed text-muted-foreground">{shorten(event.detail)}</div> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

const ENDINGS: Record<string, string> = {
  completed: 'This phase is complete.',
  failed: 'This phase stopped because of an error.',
  error: 'This phase stopped because of an error.',
  cancelled: 'This phase was cancelled.',
  aborted: 'This phase was cancelled.',
  paused: 'Paused. It goes on when you resume it.',
};

interface ChatStreamTerminalProps {
  showUserMessages?: boolean;
  emptyStateTitle?: string;
  emptyStateDescription?: string;
  /** `clean` is the assistant, `terminal` the smaller transcript in the workbench. */
  variant?: StreamVariant;
  scopeLabel?: string | null;
}

/** The conversation with an agent, as it happens. */
const ChatStreamTerminal = ({
  showUserMessages = true,
  emptyStateTitle = 'Nothing written yet',
  emptyStateDescription = 'What the agent writes appears here.',
  variant = 'terminal',
  scopeLabel = null,
}: ChatStreamTerminalProps) => {
  const {
    messages, isLoading, sessionStatus, toolStreams, runStatus, activity, readOnlySession,
    streamConnected, lastStreamActivityAt, lastStreamPingAt,
  } = useAIChat();
  const compact = variant !== 'clean';

  // The session knows best. The assessment only counts while the session has not said anything.
  const status = sessionStatus && sessionStatus !== 'idle' ? sessionStatus : runStatus;
  const ending = readOnlySession && status === 'paused' ? undefined : ENDINGS[status ?? ''];
  const isToolRunning = useMemo(() => Object.values(toolStreams ?? {}).some((stream) => stream.status === 'running'), [toolStreams]);
  const isWorking = !ending && (isLoading || sessionStatus === 'running' || isToolRunning);
  const lostConnection = isWorking && streamConnected === false && Boolean(lastStreamActivityAt || lastStreamPingAt);

  const shown = useMemo(() => readable(messages, showUserMessages), [messages, showUserMessages]);
  const events = useMemo(() => (readOnlySession ? (activity ?? []).slice(-24) : []), [activity, readOnlySession]);

  // New messages scroll into view, unless the reader has scrolled up to read something else.
  const viewRef = useRef<HTMLDivElement | null>(null);
  const isAtEnd = useRef(true);
  const lastLength = shown[shown.length - 1]?.content.length ?? 0;
  useEffect(() => {
    const view = viewRef.current;
    if (view && isAtEnd.current) view.scrollTop = view.scrollHeight;
  }, [shown.length, lastLength, isWorking]);

  return (
    <div
      ref={viewRef}
      onScroll={({ currentTarget: view }) => {
        isAtEnd.current = view.scrollHeight - view.scrollTop - view.clientHeight < 80;
      }}
      className={cn('custom-scrollbar h-full min-h-[280px] w-full overflow-y-auto overflow-x-hidden', compact ? 'px-5 py-6' : 'px-6 py-10 sm:px-10')}
    >
      <div className={cn('mx-auto flex min-h-full w-full flex-col', compact ? 'max-w-4xl' : 'max-w-3xl')}>
        <div role="log" aria-label="Conversation">
          {shown.map((message) => <MessageEntry key={message.id} message={message} compact={compact} />)}
        </div>

        {shown.length === 0 && events.length > 0 ? <PhaseEvents events={events} /> : null}

        {shown.length === 0 && events.length === 0 && !isWorking ? (
          <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
            <h3 className={cn('font-semibold tracking-tight text-foreground', compact ? 'text-[15px]' : 'text-2xl')}>
              {compact ? emptyStateTitle : 'Ask about your security work'}
            </h3>
            <p className={cn('mt-3 max-w-md leading-relaxed text-muted-foreground', compact ? 'text-[13.5px]' : 'text-[15px]')}>
              {compact
                ? emptyStateDescription
                : `The assistant reads the risks, assets and past assessments of ${scopeLabel ? `“${scopeLabel}”` : 'your scopes'}. It can explain them and suggest what to test next.`}
            </p>
          </div>
        ) : null}

        <div role="status" className="py-4 text-[13.5px] text-muted-foreground empty:hidden">
          {lostConnection ? (
            'The live view lost its connection and is trying again. The work itself goes on.'
          ) : isWorking ? (
            <span className="flex items-center gap-3">
              <span className="ns-live-mark" aria-hidden />
              {currentWork(toolStreams)}
            </span>
          ) : compact && ending ? (
            ending
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default ChatStreamTerminal;
