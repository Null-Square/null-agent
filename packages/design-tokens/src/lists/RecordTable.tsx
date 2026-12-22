import React from 'react';
import { flushSync } from 'react-dom';

import { Button } from '../Button';
import { cn } from '../cn';
import type { SeverityLevel } from '../SeverityBadge';

/**
 * RecordTable — the ONE data table. Findings, runs, assets: one row.
 *
 * Brand system, Chapter III ("Findings, runs, assets — one row" / "Every list
 * is the one data table"): a severity stripe, a bold title, quiet columns. The
 * stripe alone triages the list before you read a word. No card per row, no box
 * around the table, no per-page variant — a page that lists records renders
 * this, and differs only in its columns.
 *
 * It draws a hundred rows and offers the next hundred: thousands at once make a
 * page slow, and nobody reads that far without a filter.
 *
 * Below `md` the row collapses to stripe + title, with any column marked
 * `showOnMobile` stacked under the title.
 */

export type RecordStripe = SeverityLevel | 'none';

export interface RecordTableColumn<T> {
  key: string;
  header: React.ReactNode;
  /** Grid track for this column, e.g. `150px` or `minmax(0,0.85fr)`. */
  width?: string;
  render: (row: T) => React.ReactNode;
  /** Real data — set in mono, tabular. Chrome stays sans. */
  mono?: boolean;
  align?: 'start' | 'end';
  /** Also render under the title on small screens. */
  showOnMobile?: boolean;
  className?: string;
}

export interface RecordTableProps<T> {
  rows: T[];
  getRowKey: (row: T) => string;
  /** The bold first cell — the one thing you read. */
  title: (row: T) => React.ReactNode;
  titleHeader?: React.ReactNode;
  titleWidth?: string;
  /** A secondary line under the title (asset value, goal, target). */
  subtitle?: (row: T) => React.ReactNode;
  /**
   * 4px severity stripe. Omit entirely for lists that have no severity.
   * Anything unrecognised falls back to a neutral hairline stripe, so pages
   * can hand over a raw severity string without casting.
   */
  stripe?: (row: T) => RecordStripe | string | null | undefined;
  columns: Array<RecordTableColumn<T>>;
  onRowClick?: (row: T) => void;
  /** Trailing per-row controls; clicks inside do not open the row. */
  actions?: (row: T) => React.ReactNode;
  /**
   * On a phone, put the controls under the text instead of beside it. For rows
   * with more than one button, or a long one: beside them the title is left a
   * column one word wide.
   */
  stackActions?: boolean;
  /** Screen-reader prefix for the row button, e.g. "Open finding". */
  rowActionLabel?: (row: T) => string;
  rowClassName?: (row: T) => string | undefined;
  /**
   * Drop the column header row. For a short table whose columns are
   * self-evident, the header is a second label for something the row already
   * says — and stacked under a panel title it reads as a third heading level.
   */
  hideHeader?: boolean;
  className?: string;
}

const ROWS_AT_ONCE = 100;

const STRIPE_CLASS: Record<RecordStripe, string> = {
  critical: 'bg-critical',
  high: 'bg-high',
  medium: 'bg-medium',
  low: 'bg-low',
  info: 'bg-muted-foreground',
  none: 'bg-border',
};

const stripeClass = (tone: RecordStripe | string | null | undefined): string =>
  STRIPE_CLASS[(tone ?? '').toString().toLowerCase() as RecordStripe] ?? STRIPE_CLASS.none;

export function RecordTable<T>({
  rows,
  getRowKey,
  title,
  titleHeader = 'Name',
  titleWidth = 'minmax(0,1.6fr)',
  subtitle,
  stripe,
  columns,
  onRowClick,
  actions,
  stackActions = false,
  rowActionLabel,
  rowClassName,
  hideHeader = false,
  className,
}: RecordTableProps<T>) {
  const tracks = [
    stripe ? '4px' : null,
    titleWidth,
    ...columns.map((column) => column.width ?? 'minmax(0,0.85fr)'),
    actions ? 'max-content' : null,
  ].filter(Boolean) as string[];

  const mobileTracks = [
    stripe ? '4px' : null,
    'minmax(0,1fr)',
    actions && !stackActions ? 'max-content' : null,
  ].filter(Boolean) as string[];

  const mobileColumns = columns.filter((column) => column.showOnMobile);
  const interactive = Boolean(onRowClick);

  const tableRef = React.useRef<HTMLDivElement>(null);
  const [limit, setLimit] = React.useState(ROWS_AT_ONCE);
  const waiting = rows.length - limit;
  const showMore = () => {
    flushSync(() => setLimit(limit + ROWS_AT_ONCE));
    // The button moves down or goes, so whoever uses the keyboard goes on at the first new row.
    tableRef.current?.querySelectorAll<HTMLElement>('.ns-record-table__row')[limit]?.focus();
  };

  return (
    <div
      ref={tableRef}
      className={cn('ns-record-table', className)}
      style={{
        ['--ns-rt-cols' as string]: tracks.join(' '),
        ['--ns-rt-cols-sm' as string]: mobileTracks.join(' '),
      }}
    >
      {hideHeader ? null : (
        <div className="ns-record-table__head border-b border-border/60 py-4 text-[13px] font-medium text-muted-foreground">
          {stripe ? <span /> : null}
          <span>{titleHeader}</span>
          {columns.map((column) => (
            <span key={column.key} className={cn(column.align === 'end' && 'text-right')}>
              {column.header}
            </span>
          ))}
          {actions ? <span className="sr-only">Actions</span> : null}
        </div>
      )}

      {rows.slice(0, limit).map((row) => {
        const key = getRowKey(row);
        const secondLine = subtitle?.(row);
        return (
          <div
            key={key}
            {...(interactive
              ? {
                  role: 'button' as const,
                  tabIndex: 0,
                  'aria-label': rowActionLabel?.(row),
                  onClick: () => onRowClick?.(row),
                  onKeyDown: (event: React.KeyboardEvent) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onRowClick?.(row);
                    }
                  },
                }
              : { tabIndex: -1 })}
            className={cn(
              'ns-record-table__row group border-b border-border/60 transition-colors',
              interactive &&
                'cursor-pointer hover:bg-elevated/40 focus-visible:bg-elevated/40 focus-visible:-outline-offset-2',
              rowClassName?.(row),
            )}
          >
            {stripe ? (
              <span className={cn('h-[46px] w-[4px] self-center', stripeClass(stripe(row)))} aria-hidden />
            ) : null}

            <div className={cn('min-w-0 py-6', stackActions && 'max-md:pb-3')}>
              {/* On a phone the title is often all that tells two rows apart, so it is shown whole. */}
              <div className="break-words text-[15px] font-semibold text-foreground md:truncate">{title(row)}</div>
              {secondLine ? (
                <div className="mt-1.5 truncate text-[13px] text-muted-foreground">{secondLine}</div>
              ) : null}
              {mobileColumns.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-3 md:hidden">
                  {mobileColumns.map((column) => (
                    <span
                      key={column.key}
                      className={cn(
                        'min-w-0 truncate text-[13px] text-muted-foreground',
                        column.mono && 'font-mono tabular-nums',
                      )}
                    >
                      {column.render(row)}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {columns.map((column) => (
              <div
                key={column.key}
                className={cn(
                  'hidden min-w-0 truncate text-sm text-muted-foreground md:block',
                  column.mono && 'font-mono tabular-nums text-foreground',
                  column.align === 'end' && 'text-right',
                  column.className,
                )}
              >
                {column.render(row)}
              </div>
            ))}

            {actions ? (
              <div
                className={cn(
                  'flex items-center justify-end gap-2 py-4 md:py-0',
                  stackActions && 'max-md:col-[-2/-1] max-md:justify-start max-md:pt-0 max-md:pb-5',
                )}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
                role="presentation"
              >
                {actions(row)}
              </div>
            ) : null}
          </div>
        );
      })}

      {waiting > 0 ? (
        <div className="col-span-full flex items-center justify-between gap-4 py-5 text-sm text-muted-foreground">
          <span>
            {limit.toLocaleString()} of {rows.length.toLocaleString()}
          </span>
          <Button variant="outline" size="sm" onClick={showMore}>
            Show {Math.min(waiting, ROWS_AT_ONCE)} more
          </Button>
        </div>
      ) : null}
    </div>
  );
}
