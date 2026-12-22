import { CopyRow } from '@shared/ui/CopyRow';

/** How to start a runner. The server hands out a token only once, right after making it. */
export function RunnerStartInstructions({ token, installCommand }: { token: string; installCommand: string }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Run the command on the machine the runner should stand on. That machine needs Docker. Copy it now: the token in
        it is shown only this once, and whoever has it can sign in as this runner.
      </p>
      <div>
        <CopyRow label="Start command" value={installCommand} />
        <CopyRow label="Token on its own, if you start the container in another way" value={token} />
      </div>
    </div>
  );
}
