import { useScope } from '@shared/contexts/ScopeContext';
import {
  useDashboardSummary,
  useRiskSummaryQuery,
  useScopeTargetsQuery,
} from '@/modules/security-ops/api';

type TargetVerificationState = 'unknown' | 'missing' | 'pending' | 'verified';

/** Why nothing can start on this scope yet. Until its targets are read, nothing is claimed about them. */
const VERIFICATION_MESSAGES: Record<TargetVerificationState, string | null> = {
  unknown: null,
  missing: 'Add a target to this scope, and show that you control it. Then you can start.',
  pending: 'Show that you control a target of this scope. Nothing is tested until then.',
  verified: null,
};

/** The active scope in numbers, and whether anything may start on it. */
export function useScopeSignals() {
  const { activeScopeId, scopes } = useScope();
  const scope = scopes.find(({ id }) => id === activeScopeId) ?? null;

  const { data: summary, isLoading: summaryLoading } = useDashboardSummary(activeScopeId ?? undefined);
  const { data: riskSummary, isLoading: riskSummaryLoading } = useRiskSummaryQuery(activeScopeId);
  const { data: targets, isLoading: targetsLoading } = useScopeTargetsQuery(activeScopeId ?? '');

  const targetCount = targets?.length ?? 0;
  const verifiedTargetCount = targets?.filter((target) => target.verified).length ?? 0;
  const targetVerificationState: TargetVerificationState = !targets
    ? 'unknown'
    : targetCount === 0 ? 'missing' : verifiedTargetCount > 0 ? 'verified' : 'pending';

  return {
    scope,
    hasScope: Boolean(activeScopeId),
    targetCount,
    verifiedTargetCount,
    targetVerificationState,
    targetVerificationMessage: VERIFICATION_MESSAGES[targetVerificationState],
    assetsCount: summary?.totalAssets ?? 0,
    openRisksCount: riskSummary?.open ?? 0,
    resolvedRisksCount: riskSummary?.byState.resolved ?? 0,
    criticalCount: riskSummary?.openBySeverity.critical ?? 0,
    highCount: riskSummary?.openBySeverity.high ?? 0,
    activeAutomationsCount: summary?.activeAutomations ?? 0,
    runnersTotal: summary?.runnersTotal ?? 0,
    runnersOnline: summary?.runnersOnline ?? 0,
    loadingSignals: summaryLoading || riskSummaryLoading || targetsLoading,
  };
}
