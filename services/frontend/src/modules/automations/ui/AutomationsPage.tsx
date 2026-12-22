import { useAutomationsQuery } from '@/modules/security-ops/api';
import type { Automation } from '@/modules/security-ops/types';
import { COMPLIANCE_FRAMEWORK_SHORT_LABELS } from '@/modules/security-ops/complianceFrameworks';
import SettingsLayout from '@/modules/settings/ui/SettingsLayout';
import {
  Button,
  FacetSelect,
  IconButton,
  ListEmptyState,
  ListMetrics,
  ListSkeleton,
  QueryBar,
  RecordTable,
  StatusPill,
} from '@null-ai/design-tokens/ui';
import { useOrgPermissions } from '@modules/permissions';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { useListFilters } from '@shared/hooks/useListFilters';
import { LoadError } from '@shared/ui/LoadState';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { Edit2, Pause, Play, StepForward, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { describeTrigger } from '../lib/trigger';
import { useAutomationActions } from '../lib/useAutomationActions';
import AutomationFormModal from './components/AutomationFormModal';

const FILTERS = {
  state: ['all', 'active', 'paused'],
  trigger: ['all', 'schedule', 'event'],
} as const;

const triggerKind = ({ triggerType }: Automation) => (triggerType === 'event' ? 'event' : 'schedule');

/**
 * AutomationsPage — the assessments of the chosen scope that start by themselves.
 */
export default function AutomationsPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { data: automations, isLoading, error, refetch } = useAutomationsQuery();
  const { activeScopeId } = useScope();
  const canManageAutomations = useOrgPermissions().has('org.automation.manage');
  const actions = useAutomationActions();

  const visibleAutomations = activeScopeId
    ? (automations ?? []).filter((automation) => automation.scopeId === activeScopeId)
    : [];

  const [showCreate, setShowCreate] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<Automation | null>(null);
  const { search, setSearch, filters, setFilter, finds, isNarrowed, clear } = useListFilters(FILTERS);

  const activeCount = visibleAutomations.filter((automation) => automation.isActive).length;
  const scheduledCount = visibleAutomations.filter((automation) => triggerKind(automation) === 'schedule').length;

  const filteredAutomations = visibleAutomations.filter(
    (automation) =>
      (filters.state === 'all' || automation.isActive === (filters.state === 'active')) &&
      (filters.trigger === 'all' || triggerKind(automation) === filters.trigger) &&
      finds(automation.name, automation.goal),
  );

  if (error && !automations) {
    return (
      <SettingsLayout title="Automations">
        <LoadError subject="your automations" error={error} onRetry={() => void refetch()} />
      </SettingsLayout>
    );
  }

  return (
    <SettingsLayout
      title="Automations"
      description="Assessments that start by themselves, on a schedule or when something changes."
      actions={
        canManageAutomations && visibleAutomations.length > 0 ? (
          <Button onClick={() => setShowCreate(true)}>
            New automation
          </Button>
        ) : null
      }
    >
      <div className="space-y-6">
        {visibleAutomations.length > 0 ? (
          <>
            <ListMetrics
              label="Automation coverage"
              items={[
                { label: 'Automations', value: visibleAutomations.length },
                { label: 'Active', value: activeCount, severity: 'signal' },
                { label: 'Paused', value: visibleAutomations.length - activeCount },
                { label: 'On a schedule', value: scheduledCount },
              ]}
            />

            <QueryBar
              aria-label="Filter automations"
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search automations"
              facets={
                <>
                  <FacetSelect
                    aria-label="Filter by state"
                    label="All states"
                    value={filters.state}
                    onChange={(value) => setFilter('state', value)}
                    options={[
                      { value: 'all', label: 'All states', count: visibleAutomations.length },
                      { value: 'active', label: 'Active', count: activeCount, swatchClass: 'bg-primary' },
                      { value: 'paused', label: 'Paused', count: visibleAutomations.length - activeCount },
                    ]}
                  />
                  <FacetSelect
                    aria-label="Filter by trigger"
                    label="All triggers"
                    value={filters.trigger}
                    onChange={(value) => setFilter('trigger', value)}
                    options={[
                      { value: 'all', label: 'All triggers', count: visibleAutomations.length },
                      { value: 'schedule', label: 'On a schedule', count: scheduledCount },
                      { value: 'event', label: 'When something happens', count: visibleAutomations.length - scheduledCount },
                    ]}
                  />
                </>
              }
            />
          </>
        ) : null}

        {isLoading ? (
          <ListSkeleton label="Reading your automations" />
        ) : filteredAutomations.length === 0 ? (
          <ListEmptyState
            variant={isNarrowed ? 'filtered' : 'empty'}
            icon={isNarrowed ? 'search' : 'automations'}
            title={isNarrowed ? 'No automations match this query' : 'No automations yet'}
            description={
              isNarrowed
                ? 'Change the search or the filters to see more.'
                : 'Test this scope every week, or whenever something new appears on it, without starting it by hand.'
            }
            action={
              !isNarrowed && canManageAutomations ? (
                <Button onClick={() => setShowCreate(true)}>New automation</Button>
              ) : undefined
            }
            onClear={isNarrowed ? clear : undefined}
          />
        ) : (
          <RecordTable
            rows={filteredAutomations}
            getRowKey={(automation) => automation.id}
            titleHeader="Automation"
            titleWidth="minmax(0,1.6fr)"
            title={(automation) => automation.name}
            subtitle={(automation) =>
              [
                automation.workflowDiscipline === 'compliance'
                  ? `Compliance ${automation.complianceFrameworkKey ? COMPLIANCE_FRAMEWORK_SHORT_LABELS[automation.complianceFrameworkKey] : ''}`.trim()
                  : 'Pentest',
                describeTrigger(automation.triggerConfig),
              ].join(' · ')
            }
            rowActionLabel={(automation) => `Open automation: ${automation.name}`}
            onRowClick={(automation) => navigate(paths.automationDetail(automation.id))}
            columns={[
              {
                key: 'state',
                header: 'State',
                width: '130px',
                render: (automation) =>
                  automation.isActive && automation.deferredReason ? (
                    <StatusPill tone="warning">Could not start</StatusPill>
                  ) : (
                    <StatusPill tone={automation.isActive ? 'signal' : 'neutral'}>
                      {automation.isActive ? 'Active' : 'Paused'}
                    </StatusPill>
                  ),
                showOnMobile: true,
              },
              {
                key: 'next',
                header: 'Next',
                width: '140px',
                align: 'end',
                render: (automation) => <TimeAgo date={automation.isActive ? automation.nextRunAt : null} />,
              },
              {
                key: 'last',
                header: 'Last',
                width: '140px',
                align: 'end',
                render: (automation) => <TimeAgo date={automation.lastRunAt} />,
              },
            ]}
            stackActions
            actions={(automation) =>
              !canManageAutomations ? (
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Read only</span>
              ) : (
                <>
                  <IconButton
                    aria-label={`Run ${automation.name} now`}
                    title="Run now"
                    disabled={actions.isStarting(automation.id)}
                    onClick={() => actions.start(automation)}
                  >
                    <StepForward className="h-3.5 w-3.5" />
                  </IconButton>
                  <IconButton
                    aria-label={`${automation.isActive ? 'Pause' : 'Resume'} ${automation.name}`}
                    title={automation.isActive ? 'Pause' : 'Resume'}
                    disabled={actions.isToggling(automation.id)}
                    onClick={() => actions.toggle(automation)}
                  >
                    {automation.isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </IconButton>
                  <IconButton
                    aria-label={`Edit ${automation.name}`}
                    title="Edit"
                    onClick={() => setEditingAutomation(automation)}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </IconButton>
                  <IconButton
                    aria-label={`Delete ${automation.name}`}
                    title="Delete"
                    onClick={() => void actions.remove(automation)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconButton>
                </>
              )
            }
          />
        )}
      </div>

      <AutomationFormModal open={showCreate} onClose={() => setShowCreate(false)} />
      <AutomationFormModal open={Boolean(editingAutomation)} automation={editingAutomation} onClose={() => setEditingAutomation(null)} />
    </SettingsLayout>
  );
}
