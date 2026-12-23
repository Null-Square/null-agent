import { useNavigate } from 'react-router-dom';
import { ListEmptyState, RecordTable, StatusPill, type StatusTone } from '@null-ai/design-tokens/ui';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import type { ComplianceCheck, ComplianceCheckState } from '../../lib/complianceChecks';

const STATES: Record<ComplianceCheckState, { label: string; tone: StatusTone }> = {
  passed: { label: 'Passed', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  needs_action: { label: 'Needs something from you', tone: 'warning' },
  needs_context: { label: 'Needs more information', tone: 'warning' },
  not_checked: { label: 'Not checked', tone: 'neutral' },
};

/** The controls that one assessment looked at. */
export function ComplianceChecks({ checks }: { checks: ComplianceCheck[] }) {
  const navigate = useNavigate();
  const paths = useAppPaths();

  if (checks.length === 0) {
    return (
      <ListEmptyState
        icon="compliance"
        title="No controls checked yet"
        description="Every control this assessment checks appears here with its result."
      />
    );
  }

  return (
    <RecordTable
      rows={checks}
      getRowKey={(check) => `${check.frameworkKey}:${check.controlId}`}
      titleHeader="Control"
      title={(check) => check.title}
      subtitle={(check) => <span className="line-clamp-2">{check.detail}</span>}
      rowActionLabel={(check) => `Open control ${check.controlId}: ${check.title}`}
      onRowClick={(check) => navigate(paths.complianceControl(check.frameworkKey, check.controlId))}
      columns={[
        { key: 'control', header: 'Number', width: '110px', mono: true, render: (check) => check.controlId },
        {
          key: 'state',
          header: 'Result',
          width: '200px',
          showOnMobile: true,
          render: (check) => <StatusPill tone={STATES[check.state].tone}>{STATES[check.state].label}</StatusPill>,
        },
      ]}
    />
  );
}
