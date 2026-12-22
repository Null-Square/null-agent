import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  FacetSelect,
  ListEmptyState,
  ListMetrics,
  ListPageShell,
  ListSkeleton,
  QueryBar,
  RecordTable,
} from '@null-ai/design-tokens/ui';
import { useAuth } from '@/modules/auth';
import { useOrganizationMembersQuery, useRunnersQuery } from '@/modules/security-ops/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { LoadError } from '@shared/ui/LoadState';
import { RunnerStatusBadge } from './components/RunnerStatusBadge';
import DeployRunnerModal from './components/DeployRunnerModal';
import { TimeAgo } from '@shared/ui/TimeAgo';

type StatusFilter = 'all' | 'active' | 'offline';

const isActive = (status: string | null | undefined) => status === 'online' || status === 'busy';

export default function RunnersPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { data: runners, isLoading, error, refetch } = useRunnersQuery();
  const { data: members } = useOrganizationMembersQuery({ enabled: true });
  const { user } = useAuth();

  const currentMember = members?.find((m) => m.userId === user?.id);
  const isAdmin = currentMember?.role === 'admin';

  const [showDeploy, setShowDeploy] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const privateRunners = useMemo(
    () => (runners ?? []).filter((runner) => runner.type === 'private'),
    [runners],
  );

  const activeCount = privateRunners.filter((runner) => isActive(runner.status)).length;
  const offlineCount = privateRunners.length - activeCount;
  const assignedScopes = privateRunners.reduce((total, runner) => total + (runner.assignedScopes ?? []).length, 0);

  const filtered = useMemo(() => privateRunners.filter((runner) => {
    if (statusFilter === 'active' && !isActive(runner.status)) return false;
    if (statusFilter === 'offline' && isActive(runner.status)) return false;
    if (!search.trim()) return true;
    const query = search.trim().toLowerCase();
    return [runner.name, runner.platform].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
  }), [privateRunners, search, statusFilter]);

  const deployRunner = () => {
    setShowDeploy(true);
  };

  const hasQuery = Boolean(search.trim()) || statusFilter !== 'all';

  if (error && !runners) {
    return (
      <ListPageShell title="Runners">
        <LoadError subject="your runners" error={error} onRetry={() => void refetch()} />
      </ListPageShell>
    );
  }

  return (
    <ListPageShell
      title="Runners"
      subtitle="A runner tests from inside another network, such as an office or a private cloud. Without one, this computer does the testing."
      actions={isAdmin && privateRunners.length > 0 ? <Button onClick={deployRunner}>Add a runner</Button> : null}
    >
      {privateRunners.length > 0 ? (
        <>
          <ListMetrics
            className="mb-8"
            label="Runners"
            items={[
              { label: 'Total', value: privateRunners.length },
              { label: 'Online', value: activeCount, severity: 'signal' },
              { label: 'Offline', value: offlineCount, severity: 'high' },
              { label: 'Scopes assigned', value: assignedScopes },
            ]}
          />

          <QueryBar
            className="mb-8"
            aria-label="Filter runners"
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search runners or platforms"
            facets={
              <FacetSelect
                aria-label="Filter by status"
                label="All statuses"
                value={statusFilter}
                onChange={(value) => setStatusFilter(value as StatusFilter)}
                options={[
                  { value: 'all', label: 'All statuses', count: privateRunners.length },
                  { value: 'active', label: 'Online', count: activeCount, swatchClass: 'bg-primary' },
                  { value: 'offline', label: 'Offline', count: offlineCount },
                ]}
              />
            }
          />
        </>
      ) : null}

      {isLoading ? (
        <ListSkeleton label="Reading your runners" />
      ) : filtered.length === 0 ? (
        hasQuery ? (
          <ListEmptyState
            variant="filtered"
            icon="search"
            title="No runners match this query"
            description={`Your filters narrow ${privateRunners.length} runners down to none.`}
            onClear={() => {
              setSearch('');
              setStatusFilter('all');
            }}
          />
        ) : (
          <ListEmptyState
            icon="runner"
            title="No runners"
            description="You do not need one to test anything this computer can reach. Add a runner to test systems that only answer inside another network."
            action={isAdmin ? <Button onClick={deployRunner}>Add a runner</Button> : undefined}
          />
        )
      ) : (
        <RecordTable
          rows={filtered}
          getRowKey={(runner) => runner.id}
          titleHeader="Runner"
          title={(runner) => runner.name}
          subtitle={(runner) =>
            `${runner.platform ?? 'Unknown platform'} · ${(runner.assignedScopes ?? []).length} scopes assigned`
          }
          rowActionLabel={(runner) => `Open runner: ${runner.name}`}
          onRowClick={(runner) => navigate(paths.runnerDetail(runner.id))}
          columns={[
            {
              key: 'status',
              header: 'Status',
              width: '170px',
              render: (runner) => (
                <RunnerStatusBadge status={runner.status} healthState={runner.metadata?.healthState} />
              ),
              showOnMobile: true,
            },
            {
              key: 'heartbeat',
              header: 'Heartbeat',
              width: '150px',
              mono: true,
              align: 'end',
              render: (runner) => <TimeAgo date={runner.lastHeartbeatAt} />,
            },
          ]}
        />
      )}

      <DeployRunnerModal open={showDeploy} onClose={() => setShowDeploy(false)} />
    </ListPageShell>
  );
}
