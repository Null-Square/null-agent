import type { ReactNode } from 'react';
import { Logo } from '@null-ai/design-tokens/ui';
import { CopyRow } from '@shared/ui/CopyRow';

export interface DoorCommand {
  /** Which way of running Null AI this command is for. */
  label: string;
  command: string;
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
            {commands.map(({ label, command }) => (
              <CopyRow key={command} label={label} value={command} />
            ))}
          </div>
        ) : null}
      </div>
    </main>
  );
}
