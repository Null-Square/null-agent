import React from 'react';

import { cn } from './cn';

/** A badge is a label and nothing to press, so it is never yellow. For a state use `StatusPill`. */
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'outline';
}

export const Badge = ({ className, variant = 'default', ...props }: BadgeProps) => (
  <span
    className={cn(
      'inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wide text-foreground',
      variant === 'default' && 'border-transparent bg-elevated',
      className,
    )}
    {...props}
  />
);
