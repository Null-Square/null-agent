import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  DetailBackLink,
  DetailHeader,
  DetailPageShell,
  DetailSection,
  ListEmptyState,
  ListMeta,
  ListNotice,
  RecordTable,
  RunFindingList,
  StatusPill,
  StatusTabs,
} from '@null-ai/design-tokens/ui';
import {
  useComplianceReadinessQuery,
  useRunCodeReviewQuery,
  useRunDetailQuery,
  useRunFindingsQuery,
  useRunHelpersQuery,
  useRunInventoryDiffQuery,
  useRunPhasesQuery,
} from '@/modules/security-ops/api';
import type { Asset, CodeReviewFinding, Run } from '@/modules/security-ops/types';
import { useOrgPermissions } from '@modules/permissions';
import { SessionControl, useSessionDetailsQuery, useSessionImages } from '@modules/sessions';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { useTabParam } from '@shared/hooks/useTabParam';
import { RecordPlaceholder } from '@shared/ui/LoadState';
import { Markdown } from '@shared/ui/Markdown';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { agentsOfRun } from '../lib/agents';
import { complianceChecksOfRun } from '../lib/complianceChecks';
import { formatDuration } from '../lib/duration';
import { stripMissionEnvelopeFromPlan } from '../lib/missionEnvelopePlan';
import { standingOf } from '../lib/runStanding';
import { resolveRunSessionId } from '../lib/runState';
import { isTerminalRunStatus } from '../lib/runStatus';
import { worstFirst } from '../lib/worstFirst';
import { ActivityTab } from './components/ActivityTab';
import { AgentsTab } from './components/AgentsTab';
import { ComplianceChecks } from './components/ComplianceChecks';
import { PlanDecision } from './components/PlanDecision';
import { ReportTab } from './components/ReportTab';
import { RunStandingPills } from './components/RunStandingPills';
import { SeveritySummary } from './components/SeveritySummary';

const TABS = ['overview', 'report', 'plan', 'compliance', 'findings', 'assets', 'agents', 'activity'] as const;
type TabId = (typeof TABS)[number];

/** The report is written in the last moments, so its session is followed a little longer than the assessment. */
const LAST_WORDS_MS = 60_000;
const isSettled = (run: Run | undefined): boolean =>
  isTerminalRunStatus(run?.status) && !(Date.now() - Date.parse(run?.completedAt ?? '') < LAST_WORDS_MS);

const isUnfinished = (run: Run): boolean => run.status === 'failed' || run.status === 'cancelled';

/** The task as it was given. A long one opens on request. */
function Goal({ text }: { text: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const isLong = text.length > 320 || text.split('\n').length > 4;
  return (
    <div className="max-w-[80ch]">
      <p className={isLong && !isOpen ? 'line-clamp-4 whitespace-pre-wrap break-words' : 'whitespace-pre-wrap break-words'}>{text}</p>
      {isLong ? (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((open) => !open)}
          className="mt-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {isOpen ? 'Show less' : 'Show all'}
        </button>
      ) : null}
    </div>
  );
}

/** Why there is no summary. None of these claims that a conclusion was reached. */
const missingSummary = (run: Run): string => {
  if (!isTerminalRunStatus(run.status)) return 'It is written when the assessment finishes. What is found on the way appears under Risks.';
  return isUnfinished(run)
    ? 'This assessment did not finish, so there is no conclusion. What it did up to then is under Activity.'
    : 'This assessment finished without writing one.';
};

function AssetsTab({ assets }: { assets: Asset[] }) {
  const navigate = useNavigate();
  const paths = useAppPaths();
  if (assets.length === 0) {
    return (
      <ListEmptyState
        icon="assets"
        title="No assets found yet"
        description="Hosts, services and pages this assessment finds appear here."
      />
    );
  }
  return (
    <RecordTable
      rows={assets}
      getRowKey={(asset) => asset.id}
      titleHeader="Asset"
      title={(asset) => asset.value}
      subtitle={(asset) => <ListMeta items={[asset.kind]} />}
      rowActionLabel={(asset) => `Open asset: ${asset.value}`}
      onRowClick={(asset) => navigate(paths.assetDetail(asset.id))}
      columns={[
        {
          key: 'last-seen',
          header: 'Last seen',
          width: '150px',
          mono: true,
          align: 'end',
          render: (asset) => <TimeAgo date={asset.lastSeenAt} />,
        },
      ]}
    />
  );
}

/** One assessment: how it stands, what it found, and what it wrote. */
export default function RunDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const paths = useAppPaths();
  const permissions = useOrgPermissions();
  const [wantedTab, setTab] = useTabParam(TABS);

  const runQuery = useRunDetailQuery(id, {
    enabled: Boolean(id),
    refetchInterval: (query) => (isTerminalRunStatus(query.state.data?.status) ? false : 5_000),
  });
  const run = runQuery.data;
  const isTerminal = isTerminalRunStatus(run?.status);
  const isCodeReview = run?.workflowDiscipline === 'code_review';
  const isCompliance = run?.workflowDiscipline === 'compliance';

  const { data: runFindings = [] } = useRunFindingsQuery(id, { enabled: Boolean(run) && !isCodeReview });
  const { data: inventoryDiff } = useRunInventoryDiffQuery(id, { enabled: Boolean(run) && !isCodeReview });
  const { data: codeReview } = useRunCodeReviewQuery(id, {
    enabled: Boolean(run) && isCodeReview,
    refetchInterval: isCodeReview && !isTerminal ? 5_000 : false,
  });
  const { data: readiness } = useComplianceReadinessQuery(run?.scopeId ?? null, {
    enabled: isCompliance && Boolean(run?.scopeId),
  });
  const complianceChecks = useMemo(
    () => (isCompliance ? complianceChecksOfRun(readiness, id) : []),
    [isCompliance, readiness, id],
  );

  const refetchInterval = isSettled(run) ? false : 5_000;
  const { data: phases } = useRunPhasesQuery(id, { enabled: Boolean(run), refetchInterval });
  const { data: helpers } = useRunHelpersQuery(id, { refetchInterval });
  const sessionId = resolveRunSessionId(run);
  const { data: session } = useSessionDetailsQuery(sessionId ?? '', {
    enabled: Boolean(sessionId),
    refetchInterval,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const findImage = useSessionImages(sessionId, session?.artifacts);
  const plan = useMemo(() => stripMissionEnvelopeFromPlan(run?.plan), [run?.plan]);

  usePageTitle(run?.title);
  const backLink = <DetailBackLink label="Assessments" onClick={() => navigate('/runs')} />;
  if (!run) return <RecordPlaceholder kind="assessment" icon="runs" backLink={backLink} query={runQuery} />;

  const title = run.title || 'Untitled assessment';

  const standing = standingOf(run, session);
  const { isAwaitingApproval, notice } = standing;

  const reportMarkdown = (isCodeReview ? codeReview?.report?.markdown : session?.report)?.trim();
  // One that did not finish can leave a part of a report behind. That is not a report to hand out.
  const hasReport = Boolean(reportMarkdown && sessionId) && !isUnfinished(run);
  const summary = (isCodeReview ? codeReview?.report?.executiveSummary : session?.summary)?.trim();

  const codeFindings = worstFirst(codeReview?.findings ?? []);
  const provenFindings = codeFindings.filter(({ state }) => state === 'validated');
  const unprovenFindings = codeFindings.filter(({ state }) => state === 'candidate');
  const risks = isCodeReview ? provenFindings : worstFirst(runFindings);
  const assets = inventoryDiff?.added ?? [];
  const agents = agentsOfRun(run, phases ?? [], helpers ?? []);

  const tabs: Array<{ value: TabId; label: string; count?: number }> = [
    { value: 'overview', label: 'Overview' },
    ...(hasReport ? [{ value: 'report' as const, label: 'Report' }] : []),
    ...(plan ? [{ value: 'plan' as const, label: 'Plan' }] : []),
    ...(isCompliance
      ? [{ value: 'compliance' as const, label: 'Controls', count: complianceChecks.length }]
      : [{ value: 'findings' as const, label: 'Risks', count: risks.length }]),
    // A code review keeps a repository as an asset for the agent's memory only. It is not an asset of the user.
    ...(isCompliance || isCodeReview ? [] : [{ value: 'assets' as const, label: 'Assets', count: assets.length }]),
    ...(agents.length > 0 ? [{ value: 'agents' as const, label: 'Agents', count: agents.length }] : []),
    { value: 'activity', label: 'Activity' },
  ];
  const tab = tabs.some(({ value }) => value === wantedTab) ? wantedTab : 'overview';

  const toListItem = ({ id: findingId, title: name, severity, locations, repositoryFullName }: CodeReviewFinding) => ({
    id: findingId, title: name, severity, target: locations[0]?.filePath ?? repositoryFullName,
  });
  const openCodeFinding = (selected: { id: string }) => {
    // One that was published is a risk like any other. One that was not has only its source page.
    const riskId = codeFindings.find((finding) => finding.id === selected.id)?.riskId;
    navigate(riskId ? paths.findingDetail(riskId) : paths.codeOccurrence(selected.id));
  };

  const duration = isTerminal || run.status === 'running' ? formatDuration(run.startedAt, run.completedAt) : null;
  const facts: ReactNode[] = [
    run.scopeName ? (
      <Link to={paths.scopeDetail(run.scopeId)} className="text-foreground/85 underline decoration-border underline-offset-4 hover:decoration-foreground/60">
        {run.scopeName}
      </Link>
    ) : null,
    run.startedAt ? (
      <span>Started <TimeAgo date={run.startedAt} /></span>
    ) : (
      <span>Added <TimeAgo date={run.queuedAt ?? run.createdAt ?? null} /></span>
    ),
    duration ? <span>{isTerminal ? `Took ${duration}` : `Running for ${duration}`}</span> : null,
    <span>{run.executionTarget === 'scope_runner' ? `On ${run.runnerName ?? 'a private runner'}` : 'On this computer'}</span>,
  ];

  return (
    <DetailPageShell backLink={backLink} displayId={run.displayId}>
      <DetailHeader
        title={title}
        subline={facts}
        badges={
          <>
            <RunStandingPills run={run} standing={standing} />
            {run.impactTolerance === 'full' && run.trigger === 'manual' && !isCodeReview && !isCompliance ? (
              <StatusPill tone="warning">Full exploitation allowed</StatusPill>
            ) : null}
          </>
        }
        actions={
          <>
            {hasReport && tab !== 'report' ? <Button onClick={() => setTab('report')}>Read the report</Button> : null}
            {sessionId && standing.canBeSteered ? <SessionControl sessionId={sessionId} state={standing.state} /> : null}
            {sessionId ? (
              <Button variant="outline" onClick={() => navigate(paths.runWorkbench(run.id))}>
                Open workbench
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-8 space-y-6 empty:hidden">
        {isAwaitingApproval ? (
          permissions.has('org.run.approve') ? (
            <PlanDecision runId={run.id} onReadPlan={plan && tab !== 'plan' ? () => setTab('plan') : undefined} />
          ) : (
            <ListNotice tone="neutral" title="The plan waits for approval" description="Somebody who may approve assessments decides about it." />
          )
        ) : null}
        {notice ? <ListNotice tone="neutral" title={notice.title} description={notice.text} /> : null}
      </div>

      <StatusTabs
        className="mt-8"
        tone="bone"
        aria-label="Parts of this assessment"
        items={tabs}
        value={tab}
        onChange={(value) => setTab(value as TabId)}
      />

      <div role="tabpanel" aria-label={tabs.find(({ value }) => value === tab)?.label} className="pt-8">
        {tab === 'overview' ? (
          <div className="space-y-10">
            <SeveritySummary findings={risks} />
            {summary ? (
              <DetailSection label="Summary"><Markdown text={summary} findImage={findImage} className="text-[15px]" /></DetailSection>
            ) : null}
            {run.goal ? <DetailSection label="Task"><Goal text={run.goal} /></DetailSection> : null}
            {summary ? null : (
              <DetailSection label="Summary"><p className="max-w-[80ch] text-muted-foreground">{missingSummary(run)}</p></DetailSection>
            )}
          </div>
        ) : null}

        {tab === 'report' && sessionId && reportMarkdown ? (
          <ReportTab sessionId={sessionId} title={title} markdown={reportMarkdown} />
        ) : null}

        {tab === 'plan' ? <Markdown text={plan} className="text-[15px]" /> : null}

        {tab === 'compliance' ? <ComplianceChecks checks={complianceChecks} /> : null}

        {tab === 'findings' && !isCodeReview ? (
          <RunFindingList
            emptyTitle={isTerminal ? 'No risks found' : 'No risks found yet'}
            emptyMessage={
              isUnfinished(run)
                ? 'It did not finish, so this does not mean that there are none.'
                : isTerminal
                  ? 'Nothing could be proven to be exploitable.'
                  : 'What this assessment proves appears here at once.'
            }
            findings={worstFirst(runFindings).map(({ id: findingId, title: name, severity, assetValue }) => ({
              id: findingId, title: name, severity, target: assetValue,
            }))}
            onSelect={(finding) => navigate(paths.findingDetail(finding.id))}
          />
        ) : null}

        {tab === 'findings' && isCodeReview ? (
          <div className="space-y-10">
            {provenFindings.length > 0 || unprovenFindings.length === 0 ? (
              <RunFindingList
                emptyIcon="code-review"
                emptyTitle={isTerminal ? 'No risks found' : 'No risks found yet'}
                emptyMessage={
                  isUnfinished(run)
                    ? 'It did not finish, so this does not mean that there are none.'
                    : isTerminal ? 'Nothing in the reviewed code was worth reporting.' : 'What this review finds appears here at once.'
                }
                findings={provenFindings.map(toListItem)}
                onSelect={openCodeFinding}
              />
            ) : null}
            {unprovenFindings.length > 0 ? (
              <DetailSection label="Not proven">
                <p className="mb-5 max-w-[80ch] text-sm text-muted-foreground">
                  {isTerminal
                    ? 'The review suspected these but could not prove them. Check them before you act on them.'
                    : 'The review suspects these and has not checked them yet.'}
                </p>
                <RunFindingList findings={unprovenFindings.map(toListItem)} onSelect={openCodeFinding} />
              </DetailSection>
            ) : null}
          </div>
        ) : null}

        {tab === 'assets' ? <AssetsTab assets={assets} /> : null}
        {tab === 'agents' ? <AgentsTab agents={agents} /> : null}
        {tab === 'activity' ? <ActivityTab runId={run.id} isSettled={isSettled(run)} /> : null}
      </div>
    </DetailPageShell>
  );
}
