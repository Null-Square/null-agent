import { describe, expect, it } from 'vitest';
import type { Run, RunPhaseSessionEntry } from '@/modules/security-ops/types';
import type { WorkerTaskRecord } from '@/types/chat';
import { agentsOfRun, factsOfHelper } from './agents';

const at = (minutes: number) => Date.parse('2026-04-02T10:00:00.000Z') + minutes * 60_000;

const run = (overrides: Partial<Run> = {}) =>
  ({ status: 'completed', plannerSessionId: 'planner', executorSessionId: 'reporting', ...overrides }) as Run;

const phase = (symbol: RunPhaseSessionEntry['phase'], overrides: Partial<RunPhaseSessionEntry> = {}): RunPhaseSessionEntry => ({
  id: symbol,
  phase: symbol,
  label: symbol.charAt(0).toUpperCase() + symbol.slice(1),
  ordinal: 1,
  status: 'completed',
  rawStatus: 'completed',
  sessionId: symbol,
  startedAt: '2026-04-02T10:00:00.000Z',
  completedAt: '2026-04-02T10:13:00.000Z',
  durationMs: 780_000,
  ...overrides,
});

const helper = (overrides: Partial<WorkerTaskRecord> = {}) => ({
  taskId: 'task-1',
  parentSessionId: 'recon',
  workerSessionId: 'helper-1',
  workerType: 'recon_worker',
  status: 'completed',
  reason: 'Can run next to the main work.',
  task: 'Read the front end for API paths',
  summary: '61 paths found.',
  createdAt: at(1),
  completedAt: at(13),
  ...overrides,
}) as WorkerTaskRecord;

const outline = (agents: ReturnType<typeof agentsOfRun>) => agents.map(({ name, phase: of, state }) => [name, of, state.label]);

describe('agentsOfRun', () => {
  it('lists who planned, then the lead of each phase with the helpers it started', () => {
    const agents = agentsOfRun(
      run(),
      [phase('recon'), phase('enumeration'), phase('validation', { sessionId: null, status: 'skipped' }), phase('reporting')],
      [
        helper({ taskId: 'late', task: 'Look for GraphQL', parentSessionId: 'enumeration', status: 'failed', createdAt: at(20) }),
        helper({ taskId: 'second', task: 'List the hosts', createdAt: at(4) }),
        helper(),
      ],
    );

    expect(outline(agents)).toEqual([
      ['Planning agent', null, 'Completed'],
      ['Lead agent', 'Recon', 'Completed'],
      ['Read the front end for API paths', 'Recon', 'Completed'],
      ['List the hosts', 'Recon', 'Completed'],
      ['Lead agent', 'Enumeration', 'Completed'],
      ['Look for GraphQL', 'Enumeration', 'Failed'],
      ['Lead agent', 'Reporting', 'Completed'],
    ]);
    expect(agents[1]).toMatchObject({ sessionId: 'recon', took: '13 minutes', record: null });
    expect(agents[2]).toMatchObject({ sessionId: 'helper-1', took: '12 minutes', note: 'Reconnaissance: 61 paths found.' });
  });

  it('keeps the helpers of a session that its phase no longer knows', () => {
    const agents = agentsOfRun(run(), [phase('recon', { sessionId: 'second-try' })], [helper({ parentSessionId: 'first-try' })]);

    expect(outline(agents).at(-1)).toEqual(['Read the front end for API paths', null, 'Completed']);
  });

  it('never shows an agent at work in an assessment that is over or paused', () => {
    const states = (status: Run['status'], ...helpers: WorkerTaskRecord[]) =>
      agentsOfRun(run({ status, plannerSessionId: null }), [phase('recon', { status: 'running', completedAt: null })], helpers)
        .map(({ state, isWorking }) => [state.label, isWorking]);
    const working = helper({ status: 'running', completedAt: undefined });

    expect(states('running', working)).toEqual([['Running', true], ['Running', true]]);
    expect(states('paused', working)).toEqual([['Paused', false], ['Paused', false]]);
    expect(states('cancelled', working)[1]).toEqual(['Ended with the assessment', false]);
    expect(states('completed', helper({ status: 'awaiting_input', completedAt: undefined }))[1]).toEqual(['Ended with the assessment', false]);
  });

  it('knows who is at work while the plan is written, and when there are no phases', () => {
    expect(outline(agentsOfRun(run({ status: 'running', executorSessionId: null, activeSessionId: 'planner' }), [], [])))
      .toEqual([['Planning agent', null, 'Running']]);
    expect(outline(agentsOfRun(run({ status: 'failed', plannerSessionId: null, executorSessionId: 'only' }), [], [])))
      .toEqual([['Lead agent', null, 'Stopped']]);
    expect(agentsOfRun(run({ status: 'running', plannerSessionId: null, executorSessionId: null }), [], [])).toEqual([]);
  });
});

describe('factsOfHelper', () => {
  const mission = { question: '', whyReadyNow: '', requiredEvidence: [], expectedArtifact: '', stopCondition: '' };
  const table = (record: WorkerTaskRecord) => Object.fromEntries(factsOfHelper(record).map(({ label, value }) => [label, value]));

  it('says nothing about what is not known', () => {
    expect(factsOfHelper(helper())).toEqual([]);
  });

  it('shows the limits and the yield of a search', () => {
    expect(table(helper({
      workerType: 'enumeration_worker',
      targetRequestsUsed: 3,
      budget: { maxTargetRequests: 40, maxWallSeconds: 360 },
      mission: {
        ...mission,
        enumeration: {
          targetRef: 'https://app.example.com',
          surface: { kind: 'endpoint_set', refs: ['/api/users/{id}', '/api/orders'] },
          primarySkill: { slug: 'idor' },
          supportingSkills: [{ slug: 'jwt' }],
        },
      },
      artifact: {
        summary: '',
        confidence: 0.8,
        enumeration: {
          leads: [{}, {}],
          negativeResults: [{}],
          coverage: { uncovered: [{ ref: '/api/admin' }] },
          blockers: [{ message: 'The API asks for a second factor.' }],
          artifacts: [{ path: 'enum/users.json' }],
        },
      },
    } as unknown as Partial<WorkerTaskRecord>))).toEqual({
      Target: 'https://app.example.com',
      'Looks at': '/api/users/{id}, /api/orders',
      Skills: 'idor, jwt',
      Requests: '3 of 40 used',
      'Time limit': '360 seconds',
      Found: '2 leads, 1 ruled out',
      'Not covered': '/api/admin',
      'Blocked by': 'The API asks for a second factor.',
      Files: 'enum/users.json',
      Confidence: '80%',
    });
  });

  it('warns when an attack left something behind', () => {
    const facts = factsOfHelper(helper({
      workerType: 'attack_worker',
      lastError: 'The connection was lost.',
      mission: { ...mission, attack: { objective: 'Read one order of another customer', targetRef: 'https://shop.example.com', validatedFindingIds: ['f-1'], requestBudget: 5, timeBudgetSeconds: 60 } },
      artifact: {
        summary: '',
        attack: {
          status: 'cleanup_failed', proofClaim: 'Order 12 was read.', changedStateSummary: 'One basket was made.', evidenceIds: ['e-1'],
          cleanup: { status: 'failed', remainingRisk: 'The basket is still there', actions: ['Tried to delete it.'], evidenceIds: [] },
        },
      },
    } as unknown as Partial<WorkerTaskRecord>));

    expect(facts.filter(({ isBad }) => isBad)).toEqual([
      { label: 'Result', value: 'Cleanup failed', isBad: true },
      { label: 'Clean-up', value: 'Failed. The basket is still there. Tried to delete it.', isBad: true },
      { label: 'What went wrong', value: 'The connection was lost.', isBad: true },
    ]);
    expect(facts).toContainEqual({ label: 'Requests', value: '0 of 5 used' });
  });
});
