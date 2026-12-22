import { useNavigate } from 'react-router-dom';
import {
  FacetSelect,
  ListEmptyState,
  ListMetrics,
  ListPageShell,
  ListSkeleton,
  QueryBar,
  RecordTable,
  RunStatusBadge,
} from '@null-ai/design-tokens/ui';
import { LIST_LIMIT, useRunsQuery } from '@/modules/security-ops/api';
import { NextStepButton } from '@/modules/security-ops/ui/NextStepButton';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { useListFilters } from '@shared/hooks/useListFilters';
import { ListLimitNote } from '@shared/ui/ListLimitNote';
import { LoadError } from '@shared/ui/LoadState';
import { TimeAgo } from '@shared/ui/TimeAgo';

const FILTERS = {
  status: ['all', 'running', 'queued', 'paused', 'completed', 'failed', 'cancelled'],
  trigger: ['all', 'manual', 'scheduled', 'event'],
} as const;

export default function RunsPage() {
  const navigate = useNavigate();
  const { activeScopeId } = useScope();
  const paths = useAppPaths();
  const { search, setSearch, filters, setFilter, finds, isNarrowed, clear } = useListFilters(FILTERS);

  /* No refetchInterval override. A new or changed run now arrives as a live
     event (see `useLiveDataSync`), and the hook's own default already polls
     only while the cached list still shows active work — so an idle Runs page
     left open costs nothing, where the flat 5s override polled forever. */
  const { data: runs, isLoading, error, refetch } = useRunsQuery({ scopeId: activeScopeId });

  const rawRuns = runs ?? [];
  const isCut = rawRuns.length >= LIST_LIMIT;
  const countStatus = (status: string) => rawRuns.filter((run) => run.status === status).length;

  const filteredRuns = rawRuns.filter(
    (run) =>
      (filters.status === 'all' || run.status === filters.status) &&
      (filters.trigger === 'all' || run.trigger === filters.trigger) &&
      finds(run.title, run.goal, run.scopeName, run.displayId),
  );

  const sortedRuns = [...filteredRuns].sort((a, b) => {
    const dateA = new Date(a.startedAt ?? a.createdAt ?? 0).getTime();
    const dateB = new Date(b.startedAt ?? b.createdAt ?? 0).getTime();
    return dateB - dateA;
  });

  if (error && !runs) {
    return (
      <ListPageShell title="Assessments">
        <LoadError subject="your assessments" error={error} onRetry={() => void refetch()} />
      </ListPageShell>
    );
  }

  return (
    <ListPageShell
      title="Assessments"
      subtitle="Every pentest, compliance check and code review run on this scope."
      actions={rawRuns.length > 0 ? <NextStepButton /> : undefined}
    >
      {rawRuns.length > 0 ? (
        <>
          {/* A run in flight is live, so Active takes the signal — the one place on
              this page the yellow is spent. */}
          <ListMetrics
            className="mb-8"
            label="Assessments"
            items={[
              { label: 'Total', value: isCut ? `${LIST_LIMIT}+` : rawRuns.length },
              { label: 'Running', value: countStatus('running'), severity: 'signal' },
              { label: 'Completed', value: countStatus('completed') },
              { label: 'Failed', value: countStatus('failed'), severity: 'critical' },
            ]}
          />

          <QueryBar
            className="mb-8"
            aria-label="Filter assessments"
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by name or goal"
            facets={
              <>
                <FacetSelect
                  aria-label="Filter by status"
                  label="All statuses"
                  value={filters.status}
                  onChange={(value) => setFilter('status', value)}
                  options={[
                    { value: 'all', label: 'All statuses', count: rawRuns.length },
                    { value: 'running', label: 'Running', count: countStatus('running'), swatchClass: 'bg-primary' },
                    { value: 'queued', label: 'Queued', count: countStatus('queued') },
                    { value: 'paused', label: 'Paused', count: countStatus('paused'), swatchClass: 'bg-warning' },
                    { value: 'completed', label: 'Completed', count: countStatus('completed'), swatchClass: 'bg-success' },
                    { value: 'failed', label: 'Failed', count: countStatus('failed'), swatchClass: 'bg-destructive' },
                    { value: 'cancelled', label: 'Cancelled', count: countStatus('cancelled') },
                  ]}
                />
                <FacetSelect
                  aria-label="Filter by how it was started"
                  label="All triggers"
                  value={filters.trigger}
                  onChange={(value) => setFilter('trigger', value)}
                  options={[
                    { value: 'all', label: 'All triggers' },
                    { value: 'manual', label: 'Started by hand' },
                    { value: 'scheduled', label: 'On a schedule' },
                    { value: 'event', label: 'After an event' },
                  ]}
                />
              </>
            }
          />
          {isCut ? (
            <ListLimitNote>Only the {LIST_LIMIT} latest assessments are listed and searched here.</ListLimitNote>
          ) : null}
        </>
      ) : null}

      {isLoading ? (
        <ListSkeleton label="Reading your assessments" />
      ) : sortedRuns.length === 0 ? (
        isNarrowed ? (
          <ListEmptyState
            variant="filtered"
            icon="search"
            title="No assessments match this query"
            description={`Your filters narrow ${rawRuns.length} assessments down to none.`}
            onClear={clear}
          />
        ) : (
          <ListEmptyState
            icon="runs"
            title="No assessments yet"
            description="Nothing has been tested on this scope so far."
            action={<NextStepButton />}
          />
        )
      ) : (
        // No left stripe: the severity stripe is a risk-only device. A run's
        // axis is status, which the pill column carries.
        <RecordTable
          rows={sortedRuns}
          getRowKey={(run) => run.id}
          titleHeader="Assessment"
          titleWidth="minmax(0,1.7fr)"
          title={(run) => run.title ?? 'Untitled assessment'}
          subtitle={(run) => [run.scopeId === activeScopeId ? null : run.scopeName, run.goal].filter(Boolean).join(': ')}
          rowActionLabel={(run) => `Open assessment: ${run.title ?? 'Untitled assessment'}`}
          onRowClick={(run) => navigate(paths.runDetail(run.id))}
          columns={[
            {
              key: 'started',
              header: 'Started',
              width: '170px',
              render: (run) => (run.startedAt ? <TimeAgo date={run.startedAt} /> : 'Not started'),
              showOnMobile: true,
            },
            {
              key: 'status',
              header: 'Status',
              width: '150px',
              render: (run) => (
                <RunStatusBadge
                  status={run.status}
                  pauseReason={run.pauseReason}
                  interactionType={run.interactionType}
                />
              ),
              showOnMobile: true,
            },
            {
              key: 'findings',
              header: 'Risks',
              width: '80px',
              mono: true,
              align: 'end',
              render: (run) => ((run.findingsDiscovered ?? 0) > 0 ? run.findingsDiscovered : '—'),
            },
          ]}
        />
      )}
    </ListPageShell>
  );
}
