import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Check, Copy } from 'lucide-react';
import {
  Button,
  DetailBackLink,
  DetailHeader,
  DetailPageShell,
  DetailRailBlock,
  DetailRailField,
  DetailRailNote,
  DetailSection,
  IconButton,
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
import { RunnerStatusBadge } from './components/RunnerStatusBadge';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { toastService } from '@shared/services/toastService';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { toApiError } from '@shared/lib/apiError';
import { confirmAction } from '@shared/services/confirmAction';
import { RecordPlaceholder } from '@shared/ui/LoadState';

export default function RunnerDetailPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { id } = useParams<{ id: string }>();
  const runnerQuery = useRunnerDetailQuery(id ?? '');
  const runner = runnerQuery.data;
  const rotateToken = useRotateRunnerTokenMutation();
  const deleteRunner = useDeleteRunnerMutation();

  const [rotatedCredentials, setRotatedCredentials] = useState<{ token: string; installCommand: string } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);

  const handleCopyToken = async () => {
    if (rotatedCredentials?.token) {
      await navigator.clipboard.writeText(rotatedCredentials.token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
      toastService.success('Token copied');
    }
  };

  const handleCopyCommand = async () => {
    if (rotatedCredentials?.installCommand) {
      await navigator.clipboard.writeText(rotatedCredentials.installCommand);
      setCopiedCommand(true);
      setTimeout(() => setCopiedCommand(false), 2000);
      toastService.success('Command copied');
    }
  };

  usePageTitle(runner?.name);

  const backLink = <DetailBackLink label="Runners" onClick={() => navigate(paths.runnersList)} />;

  if (!runner) return <RecordPlaceholder kind="runner" icon="runner" backLink={backLink} query={runnerQuery} />;

  const assignedScopes = runner.scopes ?? [];
  const recentRuns: Run[] = (runner.recentRuns ?? []).map((r) => ({
    ...r,
    displayId: typeof r.displayId === 'number' ? `#r${r.displayId}` : `#r${r.id.slice(0, 4)}`,
  }));

  const healthState = runner.metadata?.healthState ?? (runner.status === 'online' ? 'healthy' : 'offline');
  const healthMessage =
    runner.metadata?.healthMessage ??
    (runner.status === 'online'
      ? 'This runner is connected and ready to test.'
      : 'This runner is not connected. Check that it is still running on its machine.');
  const needsAttention = runner.status !== 'online' || healthState === 'upgrade_required';

  const handleRotate = async () => {
    if (!id) return;
    const confirmed = await confirmAction({
      title: 'Replace the token of this runner?',
      description:
        'The current token stops working after about 30 seconds. The runner stays offline until you start it again with the new one.',
      confirmLabel: 'Replace token',
      variant: 'warning',
    });
    if (!confirmed) return;
    rotateToken.mutate(id, {
      onSuccess: (data) => {
        setRotatedCredentials(data);
        toastService.success('Token replaced', 'Start the runner again with the new token.');
      },
      onError: (error) => toastService.error('Could not replace the token', toApiError(error).message),
    });
  };

  const handleDelete = async () => {
    if (!id) return;
    const confirmed = await confirmAction({
      title: 'Delete this runner?',
      description: `"${runner.name}" can no longer connect. Private networks in the scopes that use it cannot be tested until you attach another runner. Past assessments stay.`,
      confirmLabel: 'Delete runner',
    });
    if (!confirmed) return;
    deleteRunner.mutate(id, {
      onSuccess: () => {
        toastService.success('Runner deleted');
        navigate(paths.runnersList);
      },
      onError: (error) => {
        toastService.error('Could not delete this runner', toApiError(error).message);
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
          {needsAttention ? (
            <DetailRailNote
              tone="warning"
              title={healthState === 'upgrade_required' ? 'Upgrade required' : 'Runner offline'}
            >
              {healthMessage}
            </DetailRailNote>
          ) : null}

          <DetailRailBlock label="Workflow">
            <DetailRailField label="State">
              <RunnerStatusBadge status={runner.status} healthState={runner.metadata?.healthState} />
            </DetailRailField>
            <DetailRailField label="Last heartbeat">
              <span className="font-mono text-[13px] text-foreground">
                <TimeAgo date={runner.lastHeartbeatAt} />
              </span>
            </DetailRailField>

            <Button className="w-full" onClick={() => void handleRotate()} loading={rotateToken.isPending}>
              {rotateToken.isPending ? 'Replacing…' : 'Replace token'}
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
              When someone who should not have it may have seen it. The old one stops working after about 30 seconds,
              and the runner has to be started again with the new one.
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
        {rotatedCredentials ? (
          <DetailSection
            label="New credentials"
            action={
              <Button variant="ghost" size="sm" onClick={() => setRotatedCredentials(null)}>
                Dismiss
              </Button>
            }
          >
            <p className="mb-5 text-sm text-muted-foreground">
              Copy the token now: it is shown once, and it is gone when you leave this page.
            </p>
            <div className="flex flex-col gap-4">
              <CredentialLine
                label="Runner token"
                value={rotatedCredentials.token}
                copied={copiedToken}
                onCopy={handleCopyToken}
              />
              <CredentialLine
                label="Start command"
                value={rotatedCredentials.installCommand}
                copied={copiedCommand}
                onCopy={handleCopyCommand}
              />
            </div>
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

function CredentialLine({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate border border-border bg-background px-4 py-3 font-mono text-xs text-foreground">
          {value}
        </code>
        <IconButton aria-label={`Copy ${label.toLowerCase()}`} onClick={onCopy}>
          {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
        </IconButton>
      </div>
    </div>
  );
}
