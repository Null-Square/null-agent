import { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailBackLink, DetailPageShell, ListEmptyState } from '@null-ai/design-tokens/ui';
import { useRunDetailQuery, useRunPhasesQuery } from '@/modules/security-ops/api';
import AIChatProvider from '@modules/chat/model/AIChatContext';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { RecordPlaceholder } from '@shared/ui/LoadState';
import { resolveRunSessionId } from '../lib/runState';
import { isTerminalRunStatus } from '../lib/runStatus';
import { workbenchSteps } from '../lib/workbenchSteps';
import { Workbench } from './components/Workbench';

/** The agents of one assessment at work. It follows them from phase to phase until the reader chooses one. */
export default function WorkbenchPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const paths = useAppPaths();

  const runQuery = useRunDetailQuery(id, {
    enabled: Boolean(id),
    refetchInterval: (query) => (isTerminalRunStatus(query.state.data?.status) ? false : 5_000),
  });
  const run = runQuery.data;
  const isTerminal = isTerminalRunStatus(run?.status);
  const { data: phases, isLoading: isLoadingPhases } = useRunPhasesQuery(id, {
    enabled: Boolean(run),
    refetchInterval: isTerminal ? false : 5_000,
  });
  const steps = useMemo(() => (run ? workbenchSteps(run, phases ?? []) : []), [run, phases]);
  usePageTitle(run ? `${run.title || 'Untitled assessment'}, workbench` : null);

  const backLink = (
    <DetailBackLink
      label={run ? <span className="max-sm:sr-only">Assessment</span> : 'Assessment'}
      onClick={() => navigate(id ? paths.runDetail(id) : paths.runsList)}
    />
  );
  if (!run) return <RecordPlaceholder kind="assessment" icon="runs" backLink={backLink} query={runQuery} />;

  const currentSessionId = resolveRunSessionId(run);
  // The one in the address is the reader's choice. Without one, the page shows the agent at work.
  const chosen = searchParams.get('session');
  const isKnown = Boolean(chosen) && (isLoadingPhases || steps.some(({ sessionId }) => sessionId === chosen));
  const sessionId = isKnown && chosen ? chosen : currentSessionId;

  if (!sessionId) {
    return (
      <DetailPageShell backLink={backLink}>
        <ListEmptyState
          icon="workbench"
          title="Nothing to watch yet"
          description={
            isTerminal
              ? 'This assessment ended before its agent started working, so there is no conversation to show.'
              : 'The agent has not started on this assessment yet. This page shows its work as soon as it does.'
          }
        />
      </DetailPageShell>
    );
  }

  const select = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next === currentSessionId) params.delete('session');
    else params.set('session', next);
    setSearchParams(params);
  };

  return (
    <AIChatProvider
      key={sessionId}
      sessionId={sessionId}
      runStatus={run.status}
      readOnlySession={isTerminal || sessionId !== currentSessionId}
      syncSessionList={false}
    >
      <Workbench
        run={run}
        steps={steps}
        sessionId={sessionId}
        currentSessionId={currentSessionId}
        backLink={backLink}
        onSelect={select}
        onReadPlan={() => navigate(`${paths.runDetail(run.id)}?tab=plan`)}
      />
    </AIChatProvider>
  );
}
