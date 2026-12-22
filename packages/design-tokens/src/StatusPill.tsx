import React from 'react';

import { cn } from './cn';

/**
 * StatusPill — how something stands, everywhere in the app.
 *
 * It is a word in a colour, without a frame: the filled chip belongs to severity. `signal` means at
 * work right now, and is the only tone with the flickering yellow square.
 */

export type StatusTone = 'neutral' | 'signal' | 'success' | 'warning' | 'destructive';

const TONE_TEXT: Record<StatusTone, string> = {
  neutral: 'text-muted-foreground',
  signal: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  destructive: 'text-destructive',
};

export interface StatusPillProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
  /** `false` for something that is on but not at work. */
  showDot?: boolean;
}

export const StatusPill = React.forwardRef<HTMLSpanElement, StatusPillProps>(
  ({ tone = 'neutral', showDot = true, className, children, ...props }, ref) => {
    const isLive = tone === 'signal' && showDot;

    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex w-fit items-center gap-2 whitespace-nowrap text-xs font-medium',
          TONE_TEXT[tone],
          className,
        )}
        {...props}
      >
        {isLive ? (
          <span aria-hidden className="ns-blink h-1.5 w-1.5 flex-none bg-primary" />
        ) : null}
        {children}
      </span>
    );
  },
);

StatusPill.displayName = 'StatusPill';
