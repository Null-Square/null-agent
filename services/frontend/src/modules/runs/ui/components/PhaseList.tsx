import { cn } from '@null-ai/design-tokens/ui';
import type { RunPhaseTimelineEntry } from '@/modules/security-ops/types';
import { phaseReason } from '../../lib/activity';
import { formatDuration } from '../../lib/duration';

const STATES: Record<RunPhaseTimelineEntry['status'], { label: string; bar: string }> = {
  completed: { label: 'Done', bar: 'bg-success' },
  running: { label: 'In progress', bar: 'bg-primary' },
  failed: { label: 'Stopped', bar: 'bg-destructive' },
  skipped: { label: 'Skipped', bar: 'bg-border-strong' },
  pending: { label: 'Not started', bar: 'bg-border' },
};

/** The phases of an assessment: a row on a wide screen, a list on a narrow one. */
export function PhaseList({ phases }: { phases: RunPhaseTimelineEntry[] }) {
  return (
    <ol className="grid gap-y-5 lg:auto-cols-fr lg:grid-flow-col lg:gap-x-1">
      {phases.map((phase) => {
        const { label, bar } = STATES[phase.status];
        const took = phase.status === 'completed' || phase.status === 'failed'
          ? phase.completedAt && formatDuration(phase.startedAt, phase.completedAt)
          : phase.status === 'running' ? formatDuration(phase.startedAt) : null;
        const checks = phase.validationProgress;
        return (
          <li key={phase.ordinal} className="flex gap-3 lg:block lg:pr-3">
            <span aria-hidden className={cn('w-1 flex-none lg:mb-3 lg:block lg:h-1 lg:w-full', bar)} />
            <div className="min-w-0 text-[13px] leading-snug text-muted-foreground">
              <div className={cn('text-[14.5px] font-semibold', phase.status === 'pending' ? 'text-muted-foreground' : 'text-foreground')}>
                {phase.label}
              </div>
              <div className="mt-1">{label}{took ? `, ${took}` : ''}</div>
              {checks && checks.total > 0 ? <div className="mt-1">{checks.completed} of {checks.total} leads checked</div> : null}
              {phase.reason && phase.status !== 'completed' ? <div className="mt-1 break-words">{phaseReason(phase.reason)}</div> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
