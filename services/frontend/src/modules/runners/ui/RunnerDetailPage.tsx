import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Button,
  DetailBackLink,
  DetailHeader,
  DetailPageShell,
  DetailRailBlock,
  DetailRailField,
  DetailRailNote,
  DetailSection,
  ListEmptyState,
  RecordTable,
  RunStatusBadge,
} from '@null-ai/design-tokens/ui';
import {
  useDeleteRunnerMutation,
  useRunnerDetailQuery,
  useRotateRunnerTokenMutation,
  type Run,
} from '@/modules/security-ops/api';
import { RunnerStartInstructions } from './components/RunnerStartInstructions';
import { RunnerStatusBadge } from './components/RunnerStatusBadge';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { toastService } from '@shared/services/toastService';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { describeError } from '@shared/lib/apiError';
import { confirmAction } from '@shared/services/confirmAction';
import { RecordPlaceholder } from '@shared/ui/LoadState';

export default function RunnerDetailPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { id } = useParams<{ id: string }>();
  const runnerQuery = useRunnerDetailQuery(id ?? '', { refetchInterval: 5000 });
  const runner = runnerQuery.data;
  const rotateToken = useRotateRunnerTokenMutation();
  const deleteRunner = useDeleteRunnerMutation();

  const [newCredentials, setNewCredentials] = useState<{ token: string; installCommand: string } | null>(null);

  usePageTitle(runner?.name);

  const backLink = <DetailBackLink label="Runners" onClick={() => navigate(paths.runnersList)} />;

  if (!runner) return <RecordPlaceholder kind="runner" icon="runner" backLink={backLink} query={runnerQuery} />;

  const assignedScopes = runner.scopes ?? [];
  const recentRuns: Run[] = (runner.recentRuns ?? []).map((r) => ({
    ...r,
    displayId: typeof r.displayId === 'number' ? `#r${r.displayId}` : `#r${r.id.slice(0, 4)}`,
  }));

  const isConnected = runner.status === 'online' || runner.status === 'busy';

  const handleRotate = async () => {
    if (!id) return;
    const confirmed = await confirmAction({
      title: 'Replace the token of this runner?',
      description:
        'Within a minute the runner is signed out. It stays offline until you start it again with the new token, and assessments that use it wait until then.',
      confirmLabel: 'Replace token',
      variant: 'warning',
    });
    if (!confirmed) return;
    rotateToken.mutate(id, {
      onSuccess: (data) => {
        setNewCredentials(data);
        toastService.success('Token replaced', 'Start the runner again with the new token.');
      },
      onError: (error) => toastService.error('Could not replace the token', describeError(error)),
    });
  };

  const handleDelete = async () => {
    if (!id) return;
    const confirmed = await confirmAction({
      title: 'Delete this runner?',
      description: `"${runner.name}" can no longer connect. Assessments that are still going on it are stopped. Private networks in the scopes that use it cannot be tested until you attach another runner. Finished assessments stay.`,
      confirmLabel: 'Delete runner',
    });
    if (!confirmed) return;
    deleteRunner.mutate(id, {
      onSuccess: () => {
        toastService.success('Runner deleted');
        navigate(paths.runnersList);
      },
      onError: (error) => {
        toastService.error('Could not delete this runner', describeError(error));
      },
    });
  };

  return (
    <DetailPageShell
      backLink={backLink}
      displayId={runner.id.slice(0, 8)}
      rail={
        <>
          {/* Conditional in-flight/attention block, driven by state the page
              already holds — the rail's first zone in the skeleton. */}
          {!isConnected ? (
            <DetailRailNote tone="warning" title="Not connected">
              {runner.metadata?.healthMessage ?? 'Check that this runner is still running on its machine.'}
            </DetailRailNote>
          ) : null}

          <DetailRailBlock label="Workflow">
            <DetailRailField label="State">
              <RunnerStatusBadge status={runner.status} healthState={runner.metadata?.healthState} />
            </DetailRailField>
            <DetailRailField label="Last heard">
              <span className="font-mono text-[13px] text-foreground">
                <TimeAgo date={runner.lastHeartbeatAt} />
              </span>
            </DetailRailField>

            <Button variant="outline" className="w-full" onClick={() => void handleRotate()} loading={rotateToken.isPending}>
              Replace token
            </Button>
            <Button
              variant="outline"
              className="w-full text-destructive hover:border-destructive/50"
              onClick={() => void handleDelete()}
              disabled={!id}
              loading={deleteRunner.isPending}
            >
              Delete runner
            </Button>

            <DetailRailNote title="When to replace the token">
              When someone who should not have it may have seen it, or when you need the start command again. The old
              token stops working, so the runner has to be started again with the new one.
            </DetailRailNote>
          </DetailRailBlock>
        </>
      }
    >
      <DetailHeader
        title={runner.name}
        badges={<RunnerStatusBadge status={runner.status} healthState={runner.metadata?.healthState} />}
        subline={[
          <span key="ip" className="font-mono">{runner.ipAddress || 'No address yet'}</span>,
          <span key="platform">{runner.platform || 'Unknown platform'}</span>,
          <span key="scopes">{assignedScopes.length === 1 ? '1 scope' : `${assignedScopes.length} scopes`}</span>,
        ]}
      />

      <div className="mt-10 flex flex-col gap-10">
        {newCredentials ? (
          <DetailSection
            label="Start it again"
            action={
              <Button variant="ghost" size="sm" onClick={() => setNewCredentials(null)}>
                Done
              </Button>
            }
          >
            <RunnerStartInstructions {...newCredentials} />
          </DetailSection>
        ) : null}

        <DetailSection label="Scopes">
          {assignedScopes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No scope uses this runner yet. Attach it from a scope's page.
            </p>
          ) : (
            <RecordTable
              rows={assignedScopes}
              getRowKey={(scope) => scope.id}
              titleHeader="Scope"
              title={(scope) => scope.name}
              rowActionLabel={(scope) => `Open scope: ${scope.name}`}
              onRowClick={(scope) => navigate(paths.scopeDetail(scope.id))}
              columns={[]}
            />
          )}
        </DetailSection>

        <DetailSection label="Assessments">
          {recentRuns.length === 0 ? (
            <ListEmptyState icon="runs" title="No assessments yet" description="Nothing has been tested from this runner so far." />
          ) : (
            <RecordTable
              rows={recentRuns.slice(0, 10)}
              getRowKey={(run) => run.id}
              titleHeader="Assessment"
              title={(run) => run.title ?? 'Assessment'}
              subtitle={(run) => run.goal}
              rowActionLabel={(run) => `Open assessment ${run.displayId}`}
              onRowClick={(run) => navigate(paths.runDetail(run.id))}
              columns={[
                {
                  key: 'id',
                  header: 'ID',
                  width: '120px',
                  mono: true,
                  render: (run) => run.displayId,
                },
                {
                  key: 'status',
                  header: 'Status',
                  width: '150px',
                  render: (run) => <RunStatusBadge status={run.status} />,
                  showOnMobile: true,
                },
                {
                  key: 'started',
                  header: 'Started',
                  width: '140px',
                  mono: true,
                  align: 'end',
                  render: (run) => <TimeAgo date={run.startedAt} />,
                },
              ]}
            />
          )}
        </DetailSection>
      </div>
    </DetailPageShell>
  );
}
