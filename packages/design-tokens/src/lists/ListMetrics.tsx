import React from 'react';

import { cn } from '../cn';

/**
 * ListMetrics — the figures above a list: what it adds up to, whatever the filters hide.
 *
 * The number leads and the label explains it. Figures are set in sans; mono is for data in a column.
 *
 *   - **The quiet cell.** A zero is dim, because on this product an empty severity is the best news
 *     there is. For the same reason no `severity` goes to a figure that means success.
 *   - **Flush, not boxed.** Hairlines between the cells, not a row of cards.
 *
 * On a phone each figure stands beside its label, two in a row: a strip that fills the screen hides
 * the list it sums up.
 */

export type ListMetricSeverity = 'critical' | 'high' | 'medium' | 'low' | 'signal' | 'none';

export interface ListMetricItem {
  label: string;
  value: number | string;
  /** Colours the figure. Spend it only on what should stop someone. */
  severity?: ListMetricSeverity;
  /** Small trailing unit — "%", "m", " / 38". Set at 0.34em, per `.dnum em`. */
  unit?: string;
}

export interface ListMetricsProps {
  /** Optional group kicker, e.g. "Severity exposure". */
  label?: string;
  items: ListMetricItem[];
  className?: string;
}

const SEVERITY_CLASS: Record<ListMetricSeverity, string> = {
  critical: 'text-critical',
  high: 'text-high',
  medium: 'text-medium',
  low: 'text-low',
  signal: 'text-primary',
  none: 'text-foreground',
};

export const ListMetrics: React.FC<ListMetricsProps> = ({ label, items, className }) => (
  <div className={className}>
    {label ? (
      <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{label}</div>
    ) : null}

    <div className="grid grid-cols-2 md:flex">
      {items.map((item, index) => {
        const isZero = item.value === 0 || item.value === '0';
        const isAlone = index === items.length - 1 && index % 2 === 0;
        return (
          <div
            key={item.label}
            className={cn(
              'flex min-w-0 flex-1 items-baseline gap-2.5 border-border px-4 py-3 md:block md:min-h-[140px] md:px-6 md:py-7',
              isAlone && 'col-span-2',
              index % 2 === 1 && 'border-l',
              index > 1 && 'border-t md:border-t-0',
              index > 0 && 'md:border-l',
            )}
          >
            <div
              className={cn(
                'text-2xl font-extrabold leading-none tracking-[-0.05em] tabular-nums md:text-[3rem]',
                isZero ? 'text-muted-foreground' : SEVERITY_CLASS[item.severity ?? 'none'],
              )}
            >
              {item.value}
              {item.unit ? (
                <em className="text-[0.34em] font-semibold not-italic tracking-[-0.02em] text-muted-foreground">
                  {item.unit}
                </em>
              ) : null}
            </div>
            <div className="truncate text-sm text-muted-foreground md:mt-[13px]">{item.label}</div>
          </div>
        );
      })}
    </div>
  </div>
);
