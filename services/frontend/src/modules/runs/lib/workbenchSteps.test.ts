import { describe, expect, it } from 'vitest';
import type { Run, RunPhaseSessionEntry } from '@/modules/security-ops/types';
import { workbenchSteps } from './workbenchSteps';

const run = (fields: Partial<Run> = {}): Run =>
  ({ id: 'run-1', status: 'running', goal: 'Assess', plannerSessionId: 'planner', executorSessionId: 'recon', ...fields } as Run);
const phase = (id: string, fields: Partial<RunPhaseSessionEntry> = {}): RunPhaseSessionEntry =>
  ({ id, phase: 'recon', label: 'Recon', status: 'completed', sessionId: id, ...fields } as RunPhaseSessionEntry);

describe('workbenchSteps', () => {
  it('puts the plan before the phases, and lists those that have not begun', () => {
    const steps = workbenchSteps(run(), [
      phase('recon'),
      phase('later', { phase: 'validation', label: 'Validation', status: 'pending', sessionId: null }),
    ]);
    expect(steps.map(({ label, status, sessionId }) => [label, status, sessionId])).toEqual([
      ['Planning', 'completed', 'planner'],
      ['Recon', 'completed', 'recon'],
      ['Validation', 'pending', null],
    ]);
  });

  it('tells the attempts at one phase apart', () => {
    const steps = workbenchSteps(run({ plannerSessionId: null }), [
      phase('first', { status: 'failed' }),
      phase('second', { status: 'running' }),
    ]);
    expect(steps.map(({ label }) => label)).toEqual(['Recon', 'Recon, attempt 2']);
  });

  it('does not list an agent twice that made the plan and works on a phase', () => {
    const steps = workbenchSteps(run(), [phase('planner', { phase: 'review_mapping', label: 'Mapping' })]);
    expect(steps.map(({ label }) => label)).toEqual(['Mapping']);
  });

  it.each([
    ['being written', { executorSessionId: null }, 'running'],
    ['waiting for approval', { executorSessionId: null, status: 'paused', awaitingPlanApproval: true }, 'completed'],
    ['never finished', { executorSessionId: null, status: 'failed' }, 'failed'],
  ] as const)('knows a plan that is %s', (_, fields, status) => {
    expect(workbenchSteps(run(fields as Partial<Run>), [])).toEqual([
      { id: 'planning', phase: 'planning', label: 'Planning', status, sessionId: 'planner' },
    ]);
  });

  it('has nothing for an assessment without agents', () => {
    expect(workbenchSteps(run({ plannerSessionId: null }), [])).toEqual([]);
  });
});
