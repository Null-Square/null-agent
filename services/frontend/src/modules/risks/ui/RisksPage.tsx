import { useNavigate } from 'react-router-dom';
import {
  cn,
  FacetSelect,
  ListEmptyState,
  ListMetrics,
  ListPageShell,
  ListSkeleton,
  QueryBar,
  RecordTable,
  StatusPill,
  type StatusTone,
  severityTone,
  KevBadge,
  MatchCaveatBadge,
} from '@null-ai/design-tokens/ui';
import { useRisksQuery, useRiskSummaryQuery, useRunsQuery } from '@/modules/security-ops/api';
import { isOpenRisk, RISK_STATE_LABELS, riskPath } from '@/modules/risks/riskState';
import type { RiskListItem, RiskState } from '@/modules/security-ops/types';
import { NextStepButton } from '@/modules/security-ops/ui/NextStepButton';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { useListFilters } from '@shared/hooks/useListFilters';
import { ListLimitNote } from '@shared/ui/ListLimitNote';
import { LoadError } from '@shared/ui/LoadState';

const SEVERITIES = [
  { value: 'critical', label: 'Critical', severity: 'critical', swatchClass: 'bg-critical' },
  { value: 'high', label: 'High', severity: 'high', swatchClass: 'bg-high' },
  { value: 'medium', label: 'Medium', severity: 'medium', swatchClass: 'bg-medium' },
  { value: 'low', label: 'Low', severity: 'low', swatchClass: 'bg-low' },
  { value: 'info', label: 'Info', severity: 'none', swatchClass: 'bg-muted-foreground' },
] as const;
const STATES = Object.keys(RISK_STATE_LABELS) as RiskState[];

const FILTERS = {
  severity: ['all', ...SEVERITIES.map(({ value }) => value)],
  state: ['all', 'open', ...STATES],
} as const;

const severityWord = (severity: string): string =>
  SEVERITIES.find(({ value }) => value === severity)?.label ?? 'Not rated';

// A lifecycle state is a word graded by colour. `verifying` is the only live
// one, and the only thing that blinks.
const STATE_TONE: Record<RiskState, StatusTone> = {
  potential: 'warning',
  verifying: 'signal',
  confirmed: 'destructive',
  not_reproduced: 'success',
  dismissed: 'neutral',
  resolved: 'success',
  accepted: 'neutral',
};

export default function RisksPage() {
  const navigate = useNavigate();
  const { activeScopeId } = useScope();
  const paths = useAppPaths();
  const { search, setSearch, filters, setFilter, finds, isNarrowed, clear } = useListFilters(FILTERS);

  // The server sends the worst ones first, and counts all of them.
  const { data: risks, isLoading, error, refetch } = useRisksQuery(activeScopeId);
  const { data: summary } = useRiskSummaryQuery(activeScopeId);
  const rows: RiskListItem[] = risks ?? [];
  const isCut = rows.length > 0 && rows.length < (summary?.total ?? 0);
  /* An empty list means "nothing found" only once something has looked. Before
     that it means "not tested", and the page must not congratulate anyone. */
  const { data: runs } = useRunsQuery({ scopeId: activeScopeId }, { enabled: risks?.length === 0 });
  const hasBeenTested = Boolean(runs?.some((run) => run.status === 'completed'));

  const countBySeverity = (value: string) => rows.filter((row) => row.severity === value).length;
  const countByState = (value: RiskState) => rows.filter((row) => row.state === value).length;

  const filtered = rows.filter(
    (row) =>
      (filters.severity === 'all' || row.severity === filters.severity) &&
      (filters.state === 'all' || (filters.state === 'open' ? isOpenRisk(row) : row.state === filters.state)) &&
      finds(row.title, row.assetValue),
  );

  if (error && !risks) {
    return (
      <ListPageShell title="Risks">
        <LoadError subject="your risks" error={error} onRetry={() => void refetch()} />
      </ListPageShell>
    );
  }

  return (
    <ListPageShell
      title="Risks"
      subtitle="What an attacker could use against this scope, worst first."
    >
      {/* Zeros are the best news this page can give, but only about a scope that was tested. */}
      {rows.length > 0 || (hasBeenTested && !isLoading) ? (
        // The whole scope, not the current filter.
        <ListMetrics
          className="mb-8"
          label="Open risks"
          items={SEVERITIES.map(({ value, label, severity }) => ({
            label,
            value: summary?.openBySeverity[value] ?? 0,
            severity,
          }))}
        />
      ) : null}

      {rows.length > 0 ? (
        <>
          <QueryBar
            className="mb-8"
            aria-label="Filter risks"
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search risks, assets, CVEs"
            facets={
              <>
                <FacetSelect
                  aria-label="Filter by severity"
                  label="All severities"
                  value={filters.severity}
                  onChange={(value) => setFilter('severity', value)}
                  options={[
                    { value: 'all', label: 'All severities', count: rows.length },
                    ...SEVERITIES.map(({ value, label, swatchClass }) => ({
                      value,
                      label,
                      swatchClass,
                      count: countBySeverity(value),
                    })),
                  ]}
                />
                <FacetSelect
                  aria-label="Filter by state"
                  label="All states"
                  value={filters.state}
                  onChange={(value) => setFilter('state', value)}
                  options={[
                    { value: 'all', label: 'All states', count: rows.length },
                    { value: 'open', label: 'Open', count: rows.filter(isOpenRisk).length },
                    ...STATES.map((state) => ({
                      value: state,
                      label: RISK_STATE_LABELS[state],
                      count: countByState(state),
                    })),
                  ]}
                />
              </>
            }
          />
          {isCut ? (
            <ListLimitNote>
              Only the {rows.length.toLocaleString()} most serious of {summary!.total.toLocaleString()} risks are listed
              and searched here.
            </ListLimitNote>
          ) : null}
        </>
      ) : null}

      {isLoading ? (
        <ListSkeleton label="Reading your risks" />
      ) : filtered.length === 0 ? (
        isNarrowed ? (
          <ListEmptyState
            variant="filtered"
            icon="search"
            title="No risks match this query"
            description={`Your filters narrow ${rows.length} risks down to none.`}
            onClear={clear}
          />
        ) : (
          <ListEmptyState
            icon="findings"
            title={hasBeenTested ? 'No risks found' : 'Not tested yet'}
            description={
              hasBeenTested
                ? 'The assessments run on this scope found nothing an attacker could use. Test again when something changes.'
                : 'Nothing has been tested on this scope, so there is nothing to report either way.'
            }
            action={<NextStepButton />}
          />
        )
      ) : (
        <RecordTable
          rows={filtered}
          getRowKey={(row) => row.key}
          titleHeader="Risk"
          title={(row) => row.title}
          stripe={(row) => row.severity}
          rowActionLabel={(row) => `Open risk: ${row.title}`}
          onRowClick={(row) => navigate(riskPath(paths, row))}
          columns={[
            {
              key: 'severity',
              header: 'Severity',
              width: '130px',
              render: (row) => (
                <>
                  <span className={cn('font-medium', severityTone(row.severity))}>{severityWord(row.severity)}</span>
                  {row.cvssScore != null ? (
                    <span className="ml-2 font-mono text-[13px] tabular-nums">{row.cvssScore.toFixed(1)}</span>
                  ) : null}
                </>
              ),
              showOnMobile: true,
            },
            {
              key: 'asset',
              header: 'Asset',
              render: (row) => row.assetValue ?? (row.sourceKind === 'code_review' ? 'Source code' : 'Whole scope'),
              showOnMobile: true,
            },
            {
              key: 'state',
              header: 'State',
              width: '160px',
              render: (row) => (
                <span className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={STATE_TONE[row.state]}>{RISK_STATE_LABELS[row.state]}</StatusPill>
                  {row.kevListed ? <KevBadge /> : null}
                  {row.backportRisk ? <MatchCaveatBadge kind="backport" /> : null}
                  {row.versionConflict ? <MatchCaveatBadge kind="conflict" /> : null}
                </span>
              ),
              showOnMobile: true,
            },
          ]}
        />
      )}
    </ListPageShell>
  );
}
