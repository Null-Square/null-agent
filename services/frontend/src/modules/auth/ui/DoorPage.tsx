import { useState, type ReactNode } from 'react';
import { Logo } from '@null-ai/design-tokens/ui';

export interface DoorCommand {
  /** Which way of running Null AI this command is for. */
  label: string;
  command: string;
}

function CommandRow({ label, command }: DoorCommand) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard here: the command is on screen to select.
    }
  };

  return (
    <div className="flex items-center gap-4 border-b border-border py-4">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-muted-foreground">{label}</div>
        <code className="mt-1 block break-all font-mono text-[13px] text-foreground">{command}</code>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy: ${command}`}
        className="flex-none border border-border px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** The screens before the app: one mark, one sentence, and the command that moves things on. */
export function DoorPage({
  title,
  description,
  commands = [],
  status,
}: {
  title: string;
  description: ReactNode;
  commands?: DoorCommand[];
  /** A live line, for a page that is waiting for something. */
  status?: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-16 text-foreground">
      <div className="w-full max-w-lg">
        <Logo alt="Null AI" className="h-9 w-9" />
        <h1 className="mt-8 text-3xl font-extrabold tracking-[-0.03em]">{title}</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">{description}</p>
        {status ? (
          <p role="status" className="mt-6 flex items-center gap-3 text-sm text-foreground">
            <span aria-hidden className="ns-live-mark h-[7px] w-[7px] flex-none bg-primary" />
            {status}
          </p>
        ) : null}
        {commands.length > 0 ? (
          <div className="mt-8 border-t border-border">
            {commands.map((row) => (
              <CommandRow key={row.command} {...row} />
            ))}
          </div>
        ) : null}
      </div>
    </main>
  );
}
