import type { RunPhaseDisplayStatus } from '@/modules/security-ops/types';

/** How a phase stands: in a word, and in a colour that always goes with the word. */
export const PHASE_STATES: Record<RunPhaseDisplayStatus, { label: string; colour: string }> = {
  completed: { label: 'Done', colour: 'bg-success' },
  running: { label: 'In progress', colour: 'bg-primary' },
  failed: { label: 'Stopped', colour: 'bg-destructive' },
  skipped: { label: 'Skipped', colour: 'bg-border-strong' },
  pending: { label: 'Not started', colour: 'bg-border-strong' },
};
