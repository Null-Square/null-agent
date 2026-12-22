import { useState } from 'react';

/** A value to take somewhere else, under its name, with the button that copies it. */
export function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard here: the value is on screen to select.
    }
  };

  return (
    <div className="flex items-center gap-4 border-b border-border py-4 text-left">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-muted-foreground">{label}</div>
        <code className="mt-1 block break-all font-mono text-[13px] text-foreground">{value}</code>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy: ${label}`}
        className="flex-none border border-border px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
