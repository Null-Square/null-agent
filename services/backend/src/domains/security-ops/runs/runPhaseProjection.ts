import type { RunPhaseStatus } from './PhaseProfileRegistry';

/** The phases a reader is shown, in the words they are shown with. */
const PHASE_LABELS = {
  recon: 'Recon',
  enumeration: 'Enumeration',
  validation: 'Validation',
  exploitation: 'Exploitation',
  evidence: 'Evidence',
  control_assessment: 'Control assessment',
  reporting: 'Reporting',
  review_mapping: 'Mapping',
  review_analysis: 'Analysis',
  review_validation: 'Validation',
  review_reporting: 'Reporting',
} as const;

const SKIPPED = 'controlled_exploitation_skipped:';

export type RunPhaseSymbol = keyof typeof PHASE_LABELS;
export type ProjectedRunPhaseStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

type Moment = Date | string | number | null | undefined;

export type RunPhaseProjectionRow = {
  id: string;
  ordinal: number;
  phaseKey: string;
  status: string;
  sessionId?: string | null;
  startedAt?: Moment;
  completedAt?: Moment;
  lastError?: string | null;
};

export type ProjectedRunPhase = {
  id: string;
  phase: RunPhaseSymbol;
  label: string;
  ordinal: number;
  status: ProjectedRunPhaseStatus;
  rawStatus: string;
  sessionId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  /** Why it was skipped or stopped. */
  reason: string | null;
};

const SHOWN = new Set<string>(Object.keys(PHASE_LABELS));
const isShown = (phaseKey: string): phaseKey is RunPhaseSymbol => SHOWN.has(phaseKey);

const toIso = (value: Moment): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * How a phase stands. The stored row can lag behind an assessment that has ended, and a phase
 * that never began was neither stopped nor finished.
 */
const statusOf = (row: RunPhaseProjectionRow, hasStarted: boolean, runStatus: string): ProjectedRunPhaseStatus => {
  if (row.lastError?.startsWith(SKIPPED)) return 'skipped';

  switch (row.status as RunPhaseStatus) {
    case 'completed':
      return 'completed';
    case 'blocked':
    case 'failed':
    case 'timed_out':
      return 'failed';
    case 'aborted':
      return hasStarted ? 'failed' : 'pending';
    case 'active':
    case 'handoff_submitted':
      if (runStatus === 'completed') return 'completed';
      return runStatus === 'failed' || runStatus === 'cancelled' ? 'failed' : 'running';
    default:
      return runStatus === 'completed' ? 'skipped' : 'pending';
  }
};

/** The phases of an assessment as they are shown, first one first. */
export function projectRunPhaseRows(
  rows: readonly RunPhaseProjectionRow[],
  runStatus: string,
): ProjectedRunPhase[] {
  return rows
    .flatMap((row): ProjectedRunPhase[] => {
      if (!isShown(row.phaseKey)) return [];
      const startedAt = toIso(row.startedAt);
      const completedAt = toIso(row.completedAt);
      const status = statusOf(row, startedAt !== null, runStatus);
      return [{
        id: row.id,
        phase: row.phaseKey,
        label: PHASE_LABELS[row.phaseKey],
        ordinal: row.ordinal,
        status,
        rawStatus: row.status,
        sessionId: row.sessionId ?? null,
        startedAt,
        completedAt,
        durationMs: startedAt && completedAt ? Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)) : null,
        reason: status === 'pending' ? null : row.lastError?.replace(SKIPPED, '') ?? null,
      }];
    })
    .sort((left, right) => left.ordinal - right.ordinal);
}
