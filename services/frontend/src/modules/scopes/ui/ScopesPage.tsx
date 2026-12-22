import { useMemo, useState } from 'react';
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
import { useAllScopesQuery } from '@/modules/security-ops/api';
import { LoadError } from '@shared/ui/LoadState';
import { TimeAgo } from '@shared/ui/TimeAgo';
import CreateScopeModal from './components/CreateScopeModal';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useOrgPermissions } from '@modules/permissions';

type TargetState = 'verified' | 'pending' | 'missing';
type StateFilter = 'all' | TargetState | 'archived';
type ModeFilter = 'all' | 'whitebox' | 'blackbox';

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
 * ScopesPage — the scopes list: target verification, execution mode, coverage.
 *
 * It shows the scopes in use. Archived ones wait behind the state filter, so that the page answers
 * "what may be tested" first and still leads back to everything else.
 */
export default function ScopesPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { data: scopes, isLoading, error, refetch } = useAllScopesQuery();
  const canCreateScope = useOrgPermissions().has('org.scope.write');
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');

  const [inUse, archived] = useMemo(() => {
    const isArchived = (scope: { status: string }) => scope.status === 'archived';
    return [(scopes ?? []).filter((scope) => !isArchived(scope)), (scopes ?? []).filter(isArchived)];
  }, [scopes]);
  const rawScopes = stateFilter === 'archived' ? archived : inUse;
  const countState = (state: TargetState) => inUse.filter((scope) => targetState(scope) === state).length;

  const filtered = useMemo(() => rawScopes.filter((scope) => {
    if (stateFilter !== 'all' && stateFilter !== 'archived' && targetState(scope) !== stateFilter) return false;
    if (modeFilter === 'whitebox' && scope.whiteboxEnabled !== true) return false;
    if (modeFilter === 'blackbox' && scope.whiteboxEnabled === true) return false;
    if (!search.trim()) return true;
    return scope.name.toLowerCase().includes(search.trim().toLowerCase());
  }), [modeFilter, rawScopes, search, stateFilter]);

  const hasQuery = Boolean(search.trim()) || stateFilter !== 'all' || modeFilter !== 'all';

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
                  value={stateFilter}
                  onChange={(value) => setStateFilter(value as StateFilter)}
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
                  value={modeFilter}
                  onChange={(value) => setModeFilter(value as ModeFilter)}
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
        hasQuery ? (
          <ListEmptyState
            variant="filtered"
            icon="search"
            title="No scopes match this query"
            description="Change the search or the filters to see more."
            onClear={() => {
              setSearch('');
              setStateFilter('all');
              setModeFilter('all');
            }}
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
                <Button variant="outline" onClick={() => setStateFilter('archived')}>Show archived scopes</Button>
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
              key: 'execution',
              header: 'Tested from',
              render: (scope) => (scope.attachedRunner ? `This computer or ${scope.attachedRunner.name}` : 'This computer'),
              showOnMobile: true,
            },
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
              width: '140px',
              mono: true,
              align: 'end',
              render: (scope) => <TimeAgo date={scope.lastRunAt ?? null} />,
            },
          ]}
        />
      )}

      <CreateScopeModal open={showCreate} onClose={() => setShowCreate(false)} />
    </SettingsLayout>
  );
}
