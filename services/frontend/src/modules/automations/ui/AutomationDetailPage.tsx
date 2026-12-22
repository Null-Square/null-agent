import { useAutomationDetailQuery } from '@/modules/security-ops/api';
import { COMPLIANCE_FRAMEWORK_SHORT_LABELS } from '@/modules/security-ops/complianceFrameworks';
import { getModelEffortLabel, useAvailableModelsQuery } from '@/modules/sessions/api';
import {
  Button,
  DetailBackLink,
  DetailHeader,
  DetailPageShell,
  DetailRailBlock,
  DetailRailField,
  DetailSection,
  ListEmptyState,
  ListNotice,
  RecordTable,
  StatusPill,
  RunStatusBadge,
} from '@null-ai/design-tokens/ui';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { RecordPlaceholder } from '@shared/ui/LoadState';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { describeTrigger } from '../lib/trigger';
import { useAutomationActions } from '../lib/useAutomationActions';
import AutomationFormModal from './components/AutomationFormModal';

/**
 * AutomationDetailPage — what starts this automation, whether that works, and what it started.
 */
export default function AutomationDetailPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { id } = useParams<{ id: string }>();
  const automationQuery = useAutomationDetailQuery(id ?? '');
  const automation = automationQuery.data;
  const { data: availableModels = [] } = useAvailableModelsQuery();
  const { scopes } = useScope();
  const actions = useAutomationActions();
  const [showEdit, setShowEdit] = useState(false);

  const backLink = <DetailBackLink label="Automations" onClick={() => navigate(paths.automationsList)} />;

  usePageTitle(automation?.name);

  if (!automation) {
    return <RecordPlaceholder kind="automation" icon="automations" backLink={backLink} query={automationQuery} />;
  }

  const { isActive, complianceFrameworkKey, modelCategory, nextRunAt, deferredReason, deferredAt } = automation;
  const framework = complianceFrameworkKey ? COMPLIANCE_FRAMEWORK_SHORT_LABELS[complianceFrameworkKey] : null;
  const model = availableModels.find(({ id: category }) => category === modelCategory);
  const runnerName = scopes.find((scope) => scope.id === automation.scopeId)?.attachedRunner?.name;
  const state = (
    <StatusPill tone={isActive ? 'signal' : 'neutral'} pulse={isActive}>{isActive ? 'Active' : 'Paused'}</StatusPill>
  );
  const nextStart = !isActive ? 'Paused' : nextRunAt ? <TimeAgo date={nextRunAt} /> : 'When it happens';

  return (
    <DetailPageShell
      backLink={backLink}
      displayId={automation.id.slice(0, 8)}
      rail={
        <>
          <DetailRailBlock label="Start">
            <div data-tour="automation-schedule" className="contents">
              <DetailRailField label="Starts">{describeTrigger(automation.triggerConfig)}</DetailRailField>
            </div>
            <DetailRailField label="Next">{nextStart}</DetailRailField>
            <DetailRailField label="Last"><TimeAgo date={automation.lastRunAt} /></DetailRailField>
            <DetailRailField label="Runs from">
              {automation.executionTarget === 'scope_runner' ? (runnerName ?? 'Private runner') : 'This computer'}
            </DetailRailField>
          </DetailRailBlock>

          <DetailRailBlock label="Actions">
            <Button className="w-full" loading={actions.isStarting(automation.id)} onClick={() => actions.start(automation)}>
              Run now
            </Button>
            <Button
              variant="outline"
              className="w-full"
              loading={actions.isToggling(automation.id)}
              onClick={() => actions.toggle(automation)}
            >
              {isActive ? 'Pause' : 'Resume'}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setShowEdit(true)}>Edit</Button>
            <Button variant="ghost" className="w-full text-destructive" onClick={() => void actions.remove(automation)}>
              Delete
            </Button>
          </DetailRailBlock>
        </>
      }
    >
      <DetailHeader
        title={automation.name}
        badges={state}
        subline={[
          <Link key="scope" to={paths.scopeDetail(automation.scopeId)} className="underline decoration-border underline-offset-4 hover:decoration-foreground">
            {automation.scopeName}
          </Link>,
          <span key="kind">{automation.workflowDiscipline === 'compliance' ? ['Compliance', framework].filter(Boolean).join(', ') : 'Pentest'}</span>,
          model ? <span key="model">{getModelEffortLabel(model)} effort</span> : null,
        ].filter(Boolean)}
      />

      {isActive && deferredReason ? (
        <ListNotice
          className="mt-8"
          title="It could not start"
          description={
            <>
              {deferredReason} {deferredAt ? <>It has been waiting since <TimeAgo date={deferredAt} />.</> : null}{' '}
              {nextRunAt ? <>Next try <TimeAgo date={nextRunAt} />.</> : null}
            </>
          }
        />
      ) : null}

      <div className="mt-10 flex flex-col gap-10">
        <DetailSection label="Goal">{automation.goal}</DetailSection>

        <DetailSection label="Assessments it started">
          <div data-tour="automation-history">
            {automation.runs.length === 0 ? (
              <ListEmptyState
                className="border-0"
                icon="runs"
                title="None yet"
                description="Every assessment this automation starts is listed here."
              />
            ) : (
              <RecordTable
                rows={automation.runs}
                getRowKey={(run) => run.runId}
                titleHeader="Assessment"
                title={(run) =>
                  typeof run.runDisplayId === 'number' ? `#r${run.runDisplayId}` : run.runId.slice(0, 8).toUpperCase()
                }
                subtitle={(run) => (run.triggerReason === 'Manual trigger' ? 'Started by hand' : 'Started by itself')}
                rowActionLabel={(run) => `Open assessment ${run.runId.slice(0, 8)}`}
                onRowClick={(run) => navigate(paths.runDetail(run.runId))}
                columns={[
                  {
                    key: 'status',
                    header: 'Status',
                    width: '150px',
                    render: (run) => <RunStatusBadge status={run.runStatus} />,
                    showOnMobile: true,
                  },
                  {
                    key: 'triggered',
                    header: 'Started',
                    width: '150px',
                    align: 'end',
                    render: (run) => <TimeAgo date={run.triggeredAt} />,
                  },
                ]}
              />
            )}
          </div>
        </DetailSection>
      </div>

      <AutomationFormModal open={showEdit} automation={automation} onClose={() => setShowEdit(false)} />
    </DetailPageShell>
  );
}
