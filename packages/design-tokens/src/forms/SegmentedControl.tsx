import React from 'react';

import { cn } from '../cn';

/**
 * SegmentedControl — a few choices, all of them in sight. For more than five, use `Select`.
 *
 * The chosen one turns to the text colour, not to yellow: yellow belongs to the action below it.
 */

export interface SegmentedControlOption<T extends string | number> {
  value: T;
  label?: React.ReactNode;
}

export interface SegmentedControlProps<T extends string | number> {
  options: ReadonlyArray<SegmentedControlOption<T> | T>;
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group, e.g. "Tests each month". */
  label: string;
  /**
   * What the segments hold. `data` (the default) is mono and tabular because
   * the segments are figures -- seat counts, test counts. `label` is the
   * chrome face, for segments that are words rather than data; mono is
   * reserved for real data, so a worded segment must not borrow it.
   */
  tone?: 'data' | 'label';
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  label,
  tone = 'data',
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  const items = options.map((option) =>
    typeof option === 'object' ? option : ({ value: option } as SegmentedControlOption<T>),
  );

  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex w-fit gap-px border border-border bg-border', className)}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={String(item.value)}
            type="button"
            onClick={() => onChange(item.value)}
            aria-pressed={selected}
            disabled={disabled}
            className={cn(
              'flex min-h-8 min-w-8 items-center justify-center px-2 py-1 text-sm font-bold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              tone === 'data' ? 'font-mono tabular-nums' : 'px-3',
              selected
                ? 'bg-foreground text-background'
                : 'bg-background text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label ?? item.value}
          </button>
        );
      })}
    </div>
  );
}
