import { memo, useMemo } from 'react';
import { useAIChat } from '@modules/chat/model/AIChatContext';
import { useStickToEnd } from '@shared/hooks/useStickToEnd';
import { consoleCommands, type ConsoleCommand } from '../../lib/consoleOutput';

const Command = memo(function Command({ command: { command, isRunning, lines, skipped, problem } }: { command: ConsoleCommand }) {
  return (
    <div className="mb-6">
      <div className="flex gap-2 font-semibold text-foreground">
        <span aria-hidden className="flex-none select-none text-muted-foreground">$</span>
        <span className="min-w-0 whitespace-pre-wrap break-words">{command}</span>
      </div>
      {skipped > 0 ? (
        <div className="mt-1.5 font-sans text-muted-foreground">
          The first {skipped.toLocaleString()} {skipped === 1 ? 'line is' : 'lines are'} not shown.
        </div>
      ) : null}
      {lines.length > 0 ? (
        <div className="mt-1.5 whitespace-pre-wrap break-words text-foreground/85">
          {lines.map((line, index) => (
            <div key={index} className="min-h-[1.6em]">
              {line.map(({ text, className }, part) => (className ? <span key={part} className={className}>{text}</span> : text))}
            </div>
          ))}
        </div>
      ) : null}
      {problem ? <div className="mt-1.5 break-words font-sans text-destructive">{problem}</div> : null}
      {isRunning ? <span className="ns-live-mark mt-2 text-primary" role="img" aria-label="Running" /> : null}
    </div>
  );
});

/** What the agent runs now and what is printed, as it happens. */
export function AgentConsole() {
  const { toolStreams } = useAIChat();
  const commands = useMemo(() => consoleCommands(toolStreams), [toolStreams]);
  const { viewRef, contentRef, onScroll } = useStickToEnd();

  return (
    <div
      ref={viewRef}
      tabIndex={0}
      role="log"
      aria-label="Commands of the agent and what they print"
      // For reading, not for announcing: a scanner prints more than anybody can listen to.
      aria-live="off"
      onScroll={onScroll}
      className="custom-scrollbar h-full overflow-y-auto overflow-x-hidden px-5 py-4 font-mono text-[12px] leading-[1.6] outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-border-strong"
    >
      <div ref={contentRef}>
        {commands.length > 0 ? (
          commands.map((command) => <Command key={command.name} command={command} />)
        ) : (
          <p className="font-sans text-[13.5px] leading-relaxed text-muted-foreground">
            Nothing was run yet. Commands and what they print appear here.
          </p>
        )}
      </div>
    </div>
  );
}
