import type { ReactNode } from 'react';
import { cn, DetailSection, ListEmptyState, ListSkeleton, RecordTable } from '@null-ai/design-tokens/ui';
import { useRunActivityQuery } from '@/modules/security-ops/api';
import type { RunActivitySummary } from '@/modules/security-ops/types';
import { LoadError } from '@shared/ui/LoadState';
import { formatMilliseconds, sharesOf, type Share } from '../../lib/activity';
import { PhaseList } from './PhaseList';
import { RequestsChart } from './RequestsChart';

const clock = (time: string): string =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

function Figure({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="order-2 text-sm text-muted-foreground">{label}</dt>
      <dd className="order-1 text-2xl font-extrabold tracking-tight text-foreground">{value}</dd>
    </div>
  );
}

const BARS: Record<NonNullable<Share['tone']>, string> = {
  success: 'bg-success',
  warning: 'bg-medium',
  destructive: 'bg-critical',
};

/** How the requests divide up. The longest bar is the whole width, so that short ones stay visible. */
function Shares({ title, shares }: { title: string; shares: Share[] }) {
  const most = Math.max(...shares.map(({ count }) => count));
  return (
    <div className="min-w-0">
      <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>
      <dl className="space-y-2.5 text-[13px]">
        {shares.map(({ key, label, count, tone }) => (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="truncate text-muted-foreground">{label}</dt>
              <dd className="font-mono tabular-nums text-foreground">{count}</dd>
            </div>
            <div aria-hidden className="mt-1 h-1">
              <div className={cn('h-full', tone ? BARS[tone] : 'bg-muted-foreground')} style={{ width: `${(count / most) * 100}%` }} />
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}

const STATUS_BANDS: Record<string, string> = {
  '2xx': 'text-success',
  '4xx': 'text-medium',
  '5xx': 'text-critical',
};

function Endpoints({ endpoints }: { endpoints: RunActivitySummary['topEndpoints'] }) {
  return (
    <RecordTable
      rows={endpoints}
      getRowKey={({ id }) => id}
      titleHeader="Address"
      title={({ path }) => path}
      subtitle={({ host }) => host}
      columns={[
        {
          key: 'methods',
          header: 'Methods',
          width: '190px',
          mono: true,
          render: ({ methods }) => methods.map(({ method }) => method).join(', '),
        },
        {
          key: 'answers',
          header: 'Answers',
          width: '110px',
          mono: true,
          showOnMobile: true,
          render: ({ statusBand }) => (
            <span className={STATUS_BANDS[statusBand]}>{statusBand === 'none' ? '–' : statusBand}</span>
          ),
        },
        {
          key: 'requests',
          header: 'Requests',
          width: '110px',
          mono: true,
          align: 'end',
          render: ({ requestCount }) => requestCount,
        },
      ]}
    />
  );
}

/** What an assessment did: its phases, the requests it sent and what it came across. */
export function ActivityTab({ runId, isSettled }: { runId: string; isSettled: boolean }) {
  const query = useRunActivityQuery(runId, { refetchInterval: isSettled ? false : 5_000 });
  const activity = query.data;

  if (query.isError && !activity) {
    return <LoadError subject="the activity" error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (!activity) return <ListSkeleton label="Reading the activity" rows={4} />;

  const { totals, timeline, discoveries, topEndpoints, topHosts, authSurface, securityHeaders, phases } = activity;
  const missingHeaders = securityHeaders.missingHeaders.filter(({ missingCount }) => missingCount > 0);
  if (totals.requests === 0 && phases.length === 0 && discoveries.length === 0) {
    return isSettled ? (
      <ListEmptyState icon="activity" title="No activity recorded" description="This assessment ended before it sent a request." />
    ) : (
      <ListEmptyState icon="activity" title="No activity yet" description="Its phases and the requests it sends appear here." />
    );
  }

  return (
    <div className="space-y-10">
      {phases.length > 0 ? <DetailSection label="Phases"><PhaseList phases={phases} /></DetailSection> : null}

      {totals.requests > 0 ? (
        <DetailSection label="Requests">
          <dl className="mb-8 flex flex-wrap gap-x-8 gap-y-3">
            <Figure value={totals.requests} label={totals.requests === 1 ? 'request' : 'requests'} />
            <Figure value={totals.uniqueHosts} label={totals.uniqueHosts === 1 ? 'host' : 'hosts'} />
            <Figure value={totals.uniqueEndpoints} label={totals.uniqueEndpoints === 1 ? 'address' : 'addresses'} />
            {totals.blockedActions > 0 ? <Figure value={totals.blockedActions} label="held back" /> : null}
            {totals.averageDurationMs === null ? null : (
              <Figure value={formatMilliseconds(totals.averageDurationMs)} label="for an answer, on average" />
            )}
          </dl>
          {timeline.buckets.length > 1 && timeline.hosts.length > 0 ? (
            <RequestsChart timeline={timeline} discoveries={discoveries} />
          ) : null}
          <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
            {sharesOf(activity.distributions).map(({ title, shares }) => <Shares key={title} title={title} shares={shares} />)}
          </div>
        </DetailSection>
      ) : null}

      {discoveries.length > 0 ? (
        <DetailSection label="Seen on the way">
          <p className="mb-5 max-w-[70ch] text-sm text-muted-foreground">
            What stood out while it worked. Not all of it could be proven: what was proven is under Risks.
          </p>
          <ol className="text-sm">
            {discoveries.map(({ key, summary, category, ts }) => (
              <li key={key} className="flex gap-4 border-b border-border/60 py-3 first:pt-0 last:border-b-0">
                <span className="flex-none pt-px font-mono text-[12px] tabular-nums text-muted-foreground">{clock(ts)}</span>
                <span className="min-w-0 break-words text-foreground">{summary}</span>
                <span className="ml-auto flex-none text-[13px] text-muted-foreground first-letter:uppercase">{category.replace(/_/gu, ' ')}</span>
              </li>
            ))}
          </ol>
        </DetailSection>
      ) : null}

      {topEndpoints.length > 0 ? <DetailSection label="Most used addresses"><Endpoints endpoints={topEndpoints} /></DetailSection> : null}

      {topHosts.length > 1 ? (
        <DetailSection label="Hosts">
          <RecordTable
            rows={topHosts}
            getRowKey={({ host }) => host}
            titleHeader="Host"
            title={({ host }) => host}
            subtitle={({ firstSeenAt, lastSeenAt }) => (firstSeenAt && lastSeenAt ? `${clock(firstSeenAt)} to ${clock(lastSeenAt)}` : null)}
            columns={[{ key: 'requests', header: 'Requests', width: '110px', mono: true, align: 'end', showOnMobile: true, render: ({ requestCount }) => requestCount }]}
          />
        </DetailSection>
      ) : null}

      {authSurface.length > 0 ? (
        <DetailSection label="Refused without the right to see it">
          <RecordTable
            rows={authSurface}
            getRowKey={({ host, path }) => host + path}
            titleHeader="Address"
            title={({ path }) => path}
            subtitle={({ host }) => host}
            columns={[
              { key: 'methods', header: 'Methods', width: '190px', mono: true, render: ({ methods }) => methods.join(', ') },
              { key: 'answers', header: 'Answers', width: '110px', mono: true, showOnMobile: true, render: ({ statusCodes }) => statusCodes.join(', ') },
            ]}
          />
        </DetailSection>
      ) : null}

      {missingHeaders.length > 0 ? (
        <DetailSection label="Missing security headers">
          <dl className="max-w-xl text-sm">
            {missingHeaders.map(({ header, missingCount }) => (
              <div key={header} className="flex justify-between gap-6 border-b border-border/60 py-2.5 first:pt-0 last:border-b-0">
                <dt className="min-w-0 break-words font-mono text-[13px] text-foreground">{header}</dt>
                <dd className="flex-none text-muted-foreground">
                  missing on {missingCount} of {securityHeaders.totalEndpoints} {securityHeaders.totalEndpoints === 1 ? 'address' : 'addresses'}
                </dd>
              </div>
            ))}
          </dl>
        </DetailSection>
      ) : null}
    </div>
  );
}
