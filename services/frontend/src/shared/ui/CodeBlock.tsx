import { useCopy } from '@shared/hooks/useCopy';

/** Code, a command or a server's answer, exactly as it is, with the button that copies it. */
export function CodeBlock({ code }: { code: string }) {
  const { copied, copy } = useCopy();

  return (
    <div className="group relative my-5 first:mt-0 last:mb-0">
      {/* It scrolls, so the keyboard must be able to reach it. */}
      <pre
        tabIndex={0}
        className="scrollbar-slim overflow-x-auto border border-border bg-surface-inset p-4 pr-20 font-mono text-[12.5px] leading-[1.75] text-foreground"
      >
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={() => void copy(code)}
        aria-label={copied ? 'Copied' : 'Copy this block'}
        className="absolute right-2 top-2 border border-border bg-background px-2 py-1 text-xs font-semibold text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
