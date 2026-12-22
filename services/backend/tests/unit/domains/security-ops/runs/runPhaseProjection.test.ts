import { describe, expect, it } from 'vitest';

import { projectRunPhaseRows, type RunPhaseProjectionRow } from '@/domains/security-ops/runs/runPhaseProjection';

const phase = (row: Partial<RunPhaseProjectionRow>): RunPhaseProjectionRow => ({
  id: 'phase-1',
  ordinal: 1,
  phaseKey: 'recon',
  status: 'pending',
  ...row,
});
const startedAt = '2026-07-25T10:00:00.000Z';

describe('run phase projection', () => {
  it('projects typed exploitation denials as skipped with a user-visible reason', () => {
    expect(projectRunPhaseRows([{
      id: 'phase-exploitation',
      ordinal: 4,
      phaseKey: 'exploitation',
      status: 'completed',
      sessionId: null,
      startedAt: '2026-07-25T10:00:00.000Z',
      completedAt: '2026-07-25T10:00:01.000Z',
      lastError: 'controlled_exploitation_skipped:no_same_run_validated_finding',
    }], 'running')).toEqual([
      expect.objectContaining({
        phase: 'exploitation',
        status: 'skipped',
        rawStatus: 'completed',
        reason: 'no_same_run_validated_finding',
      }),
    ]);
  });

  it.each([
    ['completed', 'active', startedAt, 'completed'],
    ['completed', 'pending', null, 'skipped'],
    ['cancelled', 'active', startedAt, 'failed'],
    ['cancelled', 'aborted', startedAt, 'failed'],
    ['cancelled', 'aborted', null, 'pending'],
    ['failed', 'pending', null, 'pending'],
    ['running', 'handoff_submitted', startedAt, 'running'],
    ['running', 'timed_out', startedAt, 'failed'],
  ])('in a %s run, a phase stored as "%s" and begun at %s is %s', (runStatus, status, begun, shown) => {
    expect(projectRunPhaseRows([phase({ status, startedAt: begun })], runStatus)[0]!.status).toBe(shown);
  });

  it('does not give a reason for a phase that never began', () => {
    const row = phase({ status: 'aborted', lastError: 'Run cancelled by operator before phase completion' });
    expect(projectRunPhaseRows([row], 'cancelled')[0]!.reason).toBeNull();
  });

  it('shows the phases of a code review with their sessions, and leaves out what is not a phase', () => {
    const rows = [
      phase({ id: 'b', ordinal: 2, phaseKey: 'review_analysis', sessionId: 'session-2' }),
      phase({ id: 'a', phaseKey: 'review_mapping', sessionId: 'session-1' }),
      phase({ id: 'c', ordinal: 3, phaseKey: 'planning' }),
    ];
    expect(projectRunPhaseRows(rows, 'running').map(({ label, sessionId }) => [label, sessionId])).toEqual([
      ['Mapping', 'session-1'],
      ['Analysis', 'session-2'],
    ]);
  });
});
