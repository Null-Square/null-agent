import React from 'react';

import { cn } from './cn';

/** SeverityBadge — how bad something is, as a filled chip in the colour of its severity. */

export type SeverityLevel = 'critical' | 'high' | 'medium' | 'low' | 'info';

// All tiers have one shape and differ by colour alone, because they are steps of one scale.
const SEVERITY_STYLES: Record<SeverityLevel, string> = {
  critical: 'bg-critical',
  high: 'bg-high',
  medium: 'bg-medium',
  low: 'bg-low',
  // Info is not a severity that asks for anything, so it takes the quietest
  // fill in the family rather than dropping out of it.
  info: 'bg-info',
};

const SEVERITY_LABELS: Record<SeverityLevel, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

const LEVELS = new Set<SeverityLevel>(['critical', 'high', 'medium', 'low', 'info']);

const normalizeSeverity = (value: string | null | undefined): SeverityLevel =>
  (LEVELS.has((value ?? '').toLowerCase() as SeverityLevel)
    ? ((value as string).toLowerCase() as SeverityLevel)
    : 'info');

export interface SeverityBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  severity: SeverityLevel | string | null | undefined;
  /** Override the rendered text (defaults to the capitalized severity). */
  label?: string;
}

export const SeverityBadge = React.forwardRef<HTMLSpanElement, SeverityBadgeProps>(
  ({ severity, label, className, ...props }, ref) => {
    const level = normalizeSeverity(typeof severity === 'string' ? severity : undefined);
    const text =
      label ??
      (typeof severity === 'string' && !LEVELS.has(severity.toLowerCase() as SeverityLevel)
        ? severity
        : SEVERITY_LABELS[level]);
    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center whitespace-nowrap px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-background',
          SEVERITY_STYLES[level],
          className,
        )}
        {...props}
      >
        {text}
      </span>
    );
  },
);

SeverityBadge.displayName = 'SeverityBadge';
