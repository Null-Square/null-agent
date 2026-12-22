import React, { useEffect, useRef } from 'react';

import { cn } from '../cn';

/**
 * StatusTabs — the one tab strip, for navigation between page contents.
 *
 * Framework pickers, Controls / Evidence / Integrations — anything where the
 * choice changes *what the page is showing*, not which rows survive a filter.
 *
 * **Not for filtering a list.** A strip of statuses above a query bar is a
 * second filter language stacked on the first, and reads as noise (decided
 * 2026-08-11). Anything that narrows the rows below it is a `FacetSelect`
 * inside the one `QueryBar` line — findings status, exposure state, the asset
 * inventory lane and the compliance monitoring lane all moved there.
 *
 * On a list page the active underline is the page's one yellow (`tone="signal"`).
 * On a detail page the rail's verb owns the yellow, so the marker goes bone
 * (`tone="bone"`). Counts are real numbers — mono, tabular, and dim, because
 * the label is what you are aiming at.
 *
 * On the keyboard the strip is one stop: the arrow keys move along it, and Tab
 * goes on into the content. When there are more tabs than fit, it scrolls, and
 * keeps the open one in sight.
 */

export interface StatusTabItem {
  value: string;
  label: string;
  count?: number;
  /**
   * A glyph for tabs that are destinations rather than filters — a settings
   * section is a place, and the icon set exists to name places. Filter strips
   * leave this off: a status is not somewhere you go.
   */
  icon?: React.ReactNode;
  /** For something that is not there yet, such as a phase that has not begun. */
  disabled?: boolean;
}

export interface StatusTabsProps {
  items: StatusTabItem[];
  value: string;
  onChange: (value: string) => void;
  tone?: 'signal' | 'bone';
  /** Extra attributes per tab (product-tour anchors, test ids). */
  itemAttributes?: (item: StatusTabItem) => Record<string, string | undefined>;
  className?: string;
  'aria-label'?: string;
}

export const StatusTabs: React.FC<StatusTabsProps> = ({
  items,
  value,
  onChange,
  tone = 'signal',
  itemAttributes,
  className,
  'aria-label': ariaLabel = 'Filter by status',
}) => {
  const stripRef = useRef<HTMLDivElement>(null);
  // Only the strip moves. `scrollIntoView` would take the page along.
  useEffect(() => {
    const strip = stripRef.current;
    const open = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (strip && open) strip.scrollLeft = open.offsetLeft - (strip.clientWidth - open.offsetWidth) / 2;
  }, [value]);

  return (
    <div
      ref={stripRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={(event) => {
        const open = items.filter((item) => !item.disabled);
        const at = open.findIndex((item) => item.value === value);
        const next = {
          ArrowRight: (at + 1) % open.length,
          ArrowLeft: (at - 1 + open.length) % open.length,
          Home: 0,
          End: open.length - 1,
        }[event.key];
        if (next === undefined || !open[next]) return;
        event.preventDefault();
        onChange(open[next].value);
        event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:enabled')[next]?.focus();
      }}
      className={cn(
        'no-scrollbar relative flex items-center gap-x-1 overflow-x-auto overflow-y-hidden border-b border-border/60',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            tabIndex={active || !items.some((candidate) => candidate.value === value) ? 0 : -1}
            {...(itemAttributes?.(item) ?? {})}
            onClick={() => onChange(item.value)}
            className={cn(
              'relative flex flex-none items-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
              'disabled:cursor-default disabled:opacity-60',
              active ? 'text-foreground' : 'text-muted-foreground enabled:hover:text-foreground',
            )}
          >
            {item.icon ? <span className="flex flex-none">{item.icon}</span> : null}
            {item.label}
            {item.count != null ? (
              <span className="ml-2 font-mono text-xs tabular-nums text-muted-foreground">{item.count}</span>
            ) : null}
            {active ? (
              <span
                aria-hidden
                className={cn(
                  'absolute inset-x-0 bottom-0 h-0.5',
                  tone === 'signal' ? 'bg-primary' : 'bg-foreground',
                )}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
};
