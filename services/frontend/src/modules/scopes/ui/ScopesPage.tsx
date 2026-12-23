import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  FacetSelect,
  ListEmptyState,
  ListMetrics,
  ListSkeleton,
  QueryBar,
  RecordTable,
  StatusPill,
} from '@null-ai/design-tokens/ui';
import SettingsLayout from '@/modules/settings/ui/SettingsLayout';
import { useAllScopesQuery, useRunsQuery } from '@/modules/security-ops/api';
import { useListFilters } from '@shared/hooks/useListFilters';
import { LoadError } from '@shared/ui/LoadState';
import { TimeAgo } from '@shared/ui/TimeAgo';
import CreateScopeModal from './components/CreateScopeModal';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useOrgPermissions } from '@modules/permissions';

type TargetState = 'verified' | 'pending' | 'missing';

const FILTERS = {
  state: ['all', 'verified', 'pending', 'missing', 'archived'],
  mode: ['all', 'whitebox', 'blackbox'],
} as const;

const TARGET_STATE: Record<TargetState, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  verified: { label: 'Verified', tone: 'success' },
  pending: { label: 'Pending', tone: 'warning' },
  missing: { label: 'Missing', tone: 'warning' },
};

const targetState = (scope: { targetCount?: number | null; verifiedTargetCount?: number | null }): TargetState => {
  if ((scope.verifiedTargetCount ?? 0) > 0) return 'verified';
  return (scope.targetCount ?? 0) > 0 ? 'pending' : 'missing';
};

/**
 * ScopesPage — the scopes list: what each may test, and when it last was.
 *
 * It shows the scopes in use. Archived ones wait behind the state filter, so that the page answers
 * "what may be tested" first and still leads back to everything else.
 */
export default function ScopesPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { data: scopes, isLoading, error, refetch } = useAllScopesQuery();
  // Newest first, so the first one of a scope is its last assessment.
  const { data: runs } = useRunsQuery();
  const canCreateScope = useOrgPermissions().has('org.scope.write');
  const [showCreate, setShowCreate] = useState(false);
  const { search, setSearch, filters, setFilter, finds, isNarrowed, clear } = useListFilters(FILTERS);

  const inUse = (scopes ?? []).filter(({ status }) => status !== 'archived');
  const archived = (scopes ?? []).filter(({ status }) => status === 'archived');
  const rawScopes = filters.state === 'archived' ? archived : inUse;
  const countState = (state: TargetState) => inUse.filter((scope) => targetState(scope) === state).length;

  const filtered = rawScopes.filter(
    (scope) =>
      (filters.state === 'all' || filters.state === 'archived' || targetState(scope) === filters.state) &&
      (filters.mode === 'all' || (scope.whiteboxEnabled === true) === (filters.mode === 'whitebox')) &&
      finds(scope.name),
  );

  if (error && !scopes) {
    return (
      <SettingsLayout title="Scopes">
        <LoadError subject="your scopes" error={error} onRetry={() => void refetch()} />
      </SettingsLayout>
    );
  }

  const newScope = canCreateScope ? <Button onClick={() => setShowCreate(true)}>New scope</Button> : null;

  return (
    <SettingsLayout
      title="Scopes"
      description="A scope says what may be tested: its targets, its limits, and who authorized it. Nothing outside it is touched."
      actions={scopes && scopes.length > 0 ? newScope : null}
    >
      {scopes && scopes.length > 0 ? (
        <>
          <ListMetrics
            className="mb-8"
            label="Scope coverage"
            items={[
              { label: 'Scopes', value: inUse.length },
              { label: 'Verified targets', value: countState('verified') },
              { label: 'Missing targets', value: countState('missing'), severity: 'high' },
            ]}
          />

          <QueryBar
            className="mb-8"
            aria-label="Filter scopes"
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search scopes"
            facets={
              <>
                <FacetSelect
                  aria-label="Filter by target state"
                  label="All states"
                  value={filters.state}
                  onChange={(value) => setFilter('state', value)}
                  options={[
                    { value: 'all', label: 'All states', count: inUse.length },
                    { value: 'verified', label: 'Verified', count: countState('verified'), swatchClass: 'bg-success' },
                    { value: 'pending', label: 'Pending', count: countState('pending'), swatchClass: 'bg-warning' },
                    { value: 'missing', label: 'Missing', count: countState('missing'), swatchClass: 'bg-warning' },
                    { value: 'archived', label: 'Archived', count: archived.length },
                  ]}
                />
                <FacetSelect
                  aria-label="Filter by mode"
                  label="All modes"
                  value={filters.mode}
                  onChange={(value) => setFilter('mode', value)}
                  options={[
                    { value: 'all', label: 'All modes', count: rawScopes.length },
                    { value: 'whitebox', label: 'Whitebox', count: rawScopes.filter((s) => s.whiteboxEnabled === true).length },
                    { value: 'blackbox', label: 'Blackbox', count: rawScopes.filter((s) => s.whiteboxEnabled !== true).length },
                  ]}
                />
              </>
            }
          />
        </>
      ) : null}

      {isLoading ? (
        <ListSkeleton label="Reading your scopes" />
      ) : filtered.length === 0 ? (
        isNarrowed ? (
          <ListEmptyState
            variant="filtered"
            icon="search"
            title="No scopes match this query"
            description="Change the search or the filters to see more."
            onClear={clear}
          />
        ) : (
          <ListEmptyState
            icon="scope"
            title={archived.length > 0 ? 'No scope in use' : 'No scopes yet'}
            description={
              archived.length > 0
                ? 'Every scope is archived, so nothing is being tested. Restore one, or add what you want to test next.'
                : 'Add the first website or network you are allowed to test.'
            }
            action={
              archived.length > 0 ? (
                <Button variant="outline" onClick={() => setFilter('state', 'archived')}>Show archived scopes</Button>
              ) : newScope
            }
          />
        )
      ) : (
        <RecordTable
          rows={filtered}
          getRowKey={(scope) => scope.id}
          titleHeader="Scope"
          title={(scope) => scope.name}
          subtitle={(scope) => (scope.whiteboxEnabled === true ? 'Whitebox' : 'Blackbox')}
          rowActionLabel={(scope) => `Open scope: ${scope.name}`}
          onRowClick={(scope) => navigate(paths.scopeDetail(scope.id))}
          columns={[
            {
              key: 'state',
              header: 'Targets',
              width: '150px',
              render: (scope) => {
                if (scope.status === 'archived') return <StatusPill tone="neutral">Archived</StatusPill>;
                const state = TARGET_STATE[targetState(scope)];
                return <StatusPill tone={state.tone}>{state.label}</StatusPill>;
              },
              showOnMobile: true,
            },
            {
              key: 'last-run',
              header: 'Last assessment',
              width: '180px',
              align: 'end',
              render: (scope) => {
                const last = runs?.find((run) => run.scopeId === scope.id && run.startedAt);
                return <TimeAgo date={last?.startedAt ?? null} />;
              },
            },
          ]}
        />
      )}

      <CreateScopeModal open={showCreate} onClose={() => setShowCreate(false)} />
    </SettingsLayout>
  );
}
