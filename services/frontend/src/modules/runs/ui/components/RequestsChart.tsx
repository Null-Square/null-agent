import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@null-ai/design-tokens/ui';
import type { RunActivitySummary } from '@/modules/security-ops/types';
import { axisEnd, linesOf, NAMED_LINES } from '../../lib/activity';

const COLORS = ['var(--ns-series-1)', 'var(--ns-series-2)', 'var(--ns-series-3)', 'var(--ns-series-4)'];
const colorOf = (index: number): string => (index < NAMED_LINES ? COLORS[index]! : 'var(--ns-fg-muted)');

const clock = (time: string): string =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
const requests = (count: number): string => `${count} request${count === 1 ? '' : 's'}`;

/** The requests to each host over time, with a mark where something was discovered. */
export function RequestsChart({ timeline, discoveries }: Pick<RunActivitySummary, 'timeline' | 'discoveries'>) {
  const [moment, setMoment] = useState<number | null>(null);
  const { buckets } = timeline;
  const last = buckets.length - 1;
  const lines = useMemo(() => linesOf(timeline), [timeline]);
  const top = useMemo(() => axisEnd(Math.max(1, ...lines.flatMap(({ counts }) => counts))), [lines]);

  const start = Date.parse(buckets[0]!.ts);
  const span = Math.max(1, Date.parse(buckets[last]!.ts) - start);
  const found = useMemo(
    () => discoveries
      .map(({ key, summary, ts }) => ({ key, summary, at: (Date.parse(ts) - start) / span }))
      .filter(({ at }) => at >= 0 && at <= 1),
    [discoveries, start, span],
  );

  const xOf = (index: number): number => (index / last) * 100;
  const yOf = (count: number): number => 100 - (count / top) * 100;
  const foundAt = (index: number) => found.filter(({ at }) => Math.round(at * last) === index);
  const move = (index: number) => setMoment(Math.min(last, Math.max(0, index)));

  const onPointerMove = ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    if (width > 0) move(Math.round(((clientX - left) / width) * last));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const next = {
      ArrowRight: (moment ?? -1) + 1,
      ArrowLeft: (moment ?? last + 1) - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    move(next);
  };

  return (
    <figure className={cn(found.length > 0 && 'pt-4')}>
      <div className="flex gap-3">
        <div aria-hidden className="relative w-8 flex-none text-right font-mono text-[11px] tabular-nums text-muted-foreground">
          {[top, top / 2, 0].map((value) => (
            <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: `${yOf(value)}%` }}>{value}</span>
          ))}
        </div>

        <div
          role="slider"
          tabIndex={0}
          aria-label="Requests over time"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={moment ?? 0}
          aria-valuetext={`Around ${clock(buckets[moment ?? 0]!.ts)}: ${lines.map(({ name, counts }) => `${name} ${requests(counts[moment ?? 0]!)}`).join(', ')}`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setMoment(null)}
          onFocus={() => setMoment((at) => at ?? 0)}
          onBlur={() => setMoment(null)}
          onKeyDown={onKeyDown}
          className="relative h-48 min-w-0 flex-1 cursor-crosshair touch-pan-y"
        >
          {[0, 50, 100].map((y) => <span key={y} className="absolute inset-x-0 h-px bg-border/70" style={{ top: `${y}%` }} />)}

          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
            {lines.map(({ name, counts }, index) => (
              <polyline
                key={name}
                points={counts.map((count, at) => `${xOf(at)},${yOf(count)}`).join(' ')}
                fill="none"
                stroke={colorOf(index)}
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          {found.map(({ key, at }) => (
            <span key={key} aria-hidden className="absolute -top-4 h-2 w-2 -translate-x-1/2 bg-foreground ring-2 ring-background" style={{ left: `${at * 100}%` }} />
          ))}

          {moment === null ? null : (
            <>
              <span aria-hidden className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: `${xOf(moment)}%` }} />
              {lines.map(({ name, counts }, index) => (
                <span
                  key={name}
                  aria-hidden
                  className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 ring-2 ring-background"
                  style={{ left: `${xOf(moment)}%`, top: `${yOf(counts[moment]!)}%`, backgroundColor: colorOf(index) }}
                />
              ))}
              <div
                aria-hidden
                data-testid="requests-at"
                className="pointer-events-none absolute top-3 z-10 w-max max-w-[280px] border border-border-strong bg-popover px-3 py-2.5 text-[13px] text-popover-foreground"
                style={xOf(moment) > 50 ? { right: `calc(${100 - xOf(moment)}% + 12px)` } : { left: `calc(${xOf(moment)}% + 12px)` }}
              >
                <div className="mb-1.5 font-mono text-[11px] tabular-nums text-muted-foreground">Around {clock(buckets[moment]!.ts)}</div>
                {lines.map(({ name, counts }, index) => (
                  <div key={name} className="flex items-center gap-2">
                    <span className="h-0.5 w-3 flex-none" style={{ backgroundColor: colorOf(index) }} />
                    <span className="min-w-6 text-right font-semibold tabular-nums">{counts[moment]}</span>
                    <span className="truncate text-muted-foreground">{name}</span>
                  </div>
                ))}
                {foundAt(moment).slice(0, 3).map(({ key, summary }) => (
                  <div key={key} className="mt-2 border-t border-border pt-2 leading-snug">
                    <span className="font-semibold">Found:</span> <span className="line-clamp-2 text-muted-foreground">{summary}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div aria-hidden className="mt-2 flex justify-between pl-11 font-mono text-[11px] tabular-nums text-muted-foreground">
        <span>{clock(buckets[0]!.ts)}</span>
        <span>{clock(buckets[last]!.ts)}</span>
      </div>

      <figcaption className={cn('mt-4 flex flex-wrap gap-x-5 gap-y-1.5 pl-11 text-[13px] text-muted-foreground', lines.length < 2 && found.length === 0 && 'hidden')}>
        {lines.length > 1 ? lines.map(({ name }, index) => (
          <span key={name} className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 flex-none" style={{ backgroundColor: colorOf(index) }} />
            <span className="truncate">{name}</span>
          </span>
        )) : null}
        {found.length > 0 ? (
          <span className="flex items-center gap-2"><span aria-hidden className="h-2 w-2 flex-none bg-foreground" />Something was found</span>
        ) : null}
      </figcaption>
    </figure>
  );
}
