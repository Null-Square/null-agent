import { StatusPill, type StatusTone } from '@null-ai/design-tokens/ui';
import type { RunnerStatus } from '@/modules/security-ops/types';

/** What an absent runner waits for. All other reasons are simply "Offline". */
const ABSENT_BECAUSE = new Map<string | undefined, string>([
  ['awaiting_connect', 'Not started yet'],
  ['awaiting_redeploy', 'Needs its new token'],
  ['upgrade_required', 'Upgrade required'],
]);

const viewOf = (status: RunnerStatus, healthState?: string): { label: string; tone: StatusTone } => {
  if (status === 'online') return { label: 'Connected', tone: 'success' };
  if (status === 'busy') return { label: 'Testing', tone: 'signal' };
  const reason = ABSENT_BECAUSE.get(healthState);
  return reason ? { label: reason, tone: 'warning' } : { label: 'Offline', tone: 'destructive' };
};

/** A runner's state in one word. */
export function RunnerStatusBadge({ status, healthState }: { status: RunnerStatus; healthState?: string }) {
  const { label, tone } = viewOf(status, healthState);
  return <StatusPill tone={tone}>{label}</StatusPill>;
}
