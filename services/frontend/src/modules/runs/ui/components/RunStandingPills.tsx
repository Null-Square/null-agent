import type { SessionDisplayKind } from '@null-ai/contracts';
import { RunStatusBadge, StatusPill, type StatusTone } from '@null-ai/design-tokens/ui';
import type { Run } from '@/modules/security-ops/types';
import type { RunStanding } from '../../lib/runStanding';

const TONES: Record<SessionDisplayKind, StatusTone> = {
  idle: 'neutral',
  running: 'signal',
  recovering: 'signal',
  stopped: 'neutral',
  waiting_approval: 'warning',
  waiting_credits: 'warning',
  waiting_runner: 'warning',
  waiting_prerequisite: 'warning',
  completed: 'success',
};

/** How an assessment stands: in the words of its agent while that one works, else in its own. */
export function RunStandingPills({ run, standing }: { run: Run; standing: RunStanding }) {
  const { presentation, showsAgent, isPlanning } = standing;
  return (
    <>
      {showsAgent ? (
        <StatusPill tone={TONES[presentation.kind]}>{presentation.label}</StatusPill>
      ) : (
        <RunStatusBadge status={run.status} pauseReason={run.pauseReason} interactionType={run.interactionType} />
      )}
      {isPlanning ? <StatusPill>{run.plan?.trim() ? 'Changing the plan' : 'Writing the plan'}</StatusPill> : null}
    </>
  );
}
