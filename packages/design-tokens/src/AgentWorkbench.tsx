import React, { useState } from 'react';
import { PanelRight, PanelRightClose } from 'lucide-react';

import { Button } from './Button';
import { cn } from './cn';
import { StatusTabs } from './lists/StatusTabs';

/**
 * AgentWorkbench — an agent at work, filling the window.
 *
 * What it writes takes the wide column. What it runs and what it plans stand beside it, and can be
 * put away. Where two columns do not fit, the three become tabs, so a narrow window leaves nothing
 * out. All three stay mounted, so each is where the reader left it.
 */

export interface AgentWorkbenchProps {
  backLink?: React.ReactNode;
  title: string;
  /** How the agent stands, as a `StatusPill`. */
  status?: React.ReactNode;
  /** Quiet facts beside the status. A phone leaves them out. */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  /** The phases of the work, as `StatusTabs`. */
  phases?: React.ReactNode;
  /** What the reader has to know first, in one line. */
  notice?: React.ReactNode;
  conversation: React.ReactNode;
  console: React.ReactNode;
  plan: React.ReactNode;
  className?: string;
}

type Part = 'conversation' | 'console' | 'plan';

const PARTS: Array<{ value: Part; label: string }> = [
  { value: 'conversation', label: 'Conversation' },
  { value: 'console', label: 'Console' },
  { value: 'plan', label: 'Plan' },
];

const SideSection: React.FC<{ label: string; isOpen: boolean; className?: string; children: React.ReactNode }> = ({
  label,
  isOpen,
  className,
  children,
}) => (
  <section aria-label={label} className={cn('flex min-h-0 flex-1 flex-col', !isOpen && 'max-lg:hidden', className)}>
    <h2 className="flex-none border-b border-border/60 px-5 py-2.5 text-[13px] font-semibold text-foreground max-lg:hidden">
      {label}
    </h2>
    <div className="min-h-0 flex-1">{children}</div>
  </section>
);

export const AgentWorkbench: React.FC<AgentWorkbenchProps> = ({
  backLink,
  title,
  status,
  meta,
  actions,
  phases,
  notice,
  conversation,
  console,
  plan,
  className,
}) => {
  const [part, setPart] = useState<Part>('conversation');
  const [isSideOpen, setIsSideOpen] = useState(true);
  const sideLabel = isSideOpen ? 'Hide the console and the plan' : 'Show the console and the plan';

  return (
    <div className={cn('flex h-[calc(100dvh-3.5rem)] min-w-0 flex-col bg-background font-sans text-foreground md:h-dvh', className)}>
      <header className="flex flex-none items-center gap-4 border-b border-border px-4 py-3 sm:px-6">
        {backLink}
        <div className={cn('min-w-0 flex-1', backLink && 'border-l border-border pl-4')}>
          <h1 className="truncate text-[15px] font-semibold" title={title}>{title}</h1>
          <div className="mt-1 flex min-w-0 items-center gap-4 text-[13px] text-muted-foreground">
            {status}
            {meta ? <div className="flex min-w-0 items-center gap-4 truncate max-md:hidden">{meta}</div> : null}
          </div>
        </div>
        <div className="flex flex-none items-center gap-2">
          {actions}
          <Button
            variant="ghost"
            size="icon"
            className="max-lg:hidden"
            aria-label={sideLabel}
            aria-expanded={isSideOpen}
            title={sideLabel}
            onClick={() => setIsSideOpen((isOpen) => !isOpen)}
          >
            {isSideOpen ? <PanelRightClose className="h-4 w-4" aria-hidden /> : <PanelRight className="h-4 w-4" aria-hidden />}
          </Button>
        </div>
      </header>

      {phases}
      {notice}
      <StatusTabs
        className="flex-none lg:hidden"
        tone="bone"
        aria-label="Parts of the workbench"
        items={PARTS}
        value={part}
        onChange={(next) => setPart(next as Part)}
      />

      <div className="flex min-h-0 flex-1">
        <section
          aria-label="Conversation"
          className={cn('flex min-h-0 min-w-0 flex-1 flex-col', part !== 'conversation' && 'max-lg:hidden')}
        >
          {conversation}
        </section>
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-col max-lg:flex-1 lg:w-[clamp(340px,36%,620px)] lg:flex-none lg:border-l lg:border-border',
            part === 'conversation' && 'max-lg:hidden',
            !isSideOpen && 'lg:hidden',
          )}
        >
          <SideSection label="Console" isOpen={part === 'console'} className="lg:flex-[3]">{console}</SideSection>
          <SideSection label="Plan" isOpen={part === 'plan'} className="lg:flex-[2] lg:border-t lg:border-border">{plan}</SideSection>
        </div>
      </div>
    </div>
  );
};
