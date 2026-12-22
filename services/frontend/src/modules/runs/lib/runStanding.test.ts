import { describe, expect, it } from 'vitest';
import type { Run } from '@/modules/security-ops/types';
import type { ChatSessionSnapshot } from '@/types/chat';
import { standingOf } from './runStanding';

const run = (fields: Partial<Run> = {}): Run => ({
  id: 'run-1',
  status: 'running',
  pauseReason: null,
  interactionType: 'none',
  goal: 'Assess the shop',
  plan: '# Plan',
  plannerSessionId: 'session-planner',
  executorSessionId: 'session-1',
  runnerName: 'office',
  ...fields,
} as Run);

const session = (fields: Partial<ChatSessionSnapshot>): ChatSessionSnapshot =>
  ({ id: 'session-1', ...fields } as ChatSessionSnapshot);

const waiting = (condition: string, fields: Partial<ChatSessionSnapshot> = {}) =>
  session({ desiredExecution: 'running', condition, ...fields } as Partial<ChatSessionSnapshot>);

describe('standingOf', () => {
  it('speaks for the agent while it works, without anything to explain', () => {
    const standing = standingOf(run(), waiting('executing'));
    expect(standing).toMatchObject({ showsAgent: true, canBeSteered: true, isPlanning: false, notice: null });
    expect(standing.presentation.kind).toBe('running');
  });

  it('takes the word of the assessment until its agent is known', () => {
    const standing = standingOf(run({ status: 'paused', pauseReason: 'manual' }), session({ artifacts: [] }));
    expect(standing.showsAgent).toBe(false);
    expect(standing.state).toEqual({ status: 'paused', pauseReason: 'manual' });
    expect(standing.presentation.kind).toBe('stopped');
    expect(standingOf(run({ status: 'paused', pauseReason: 'awaiting_user' }), undefined).presentation)
      .toMatchObject({ label: 'Waiting for you', needsUser: true });
  });

  it('leaves the last word to an assessment that is over', () => {
    for (const status of ['completed', 'failed', 'cancelled'] as const) {
      expect(standingOf(run({ status }), waiting('waiting_credits'))).toMatchObject({
        showsAgent: false, canBeSteered: false, notice: null,
      });
    }
  });

  it('offers nothing but the decision while a plan waits for approval', () => {
    const standing = standingOf(
      run({ status: 'paused', pauseReason: 'approval', awaitingPlanApproval: true, executorSessionId: null }),
      waiting('waiting_approval'),
    );
    expect(standing).toMatchObject({ isAwaitingApproval: true, showsAgent: false, canBeSteered: false, notice: null });
  });

  it('does not interrupt an agent that changes a plan somebody has read already', () => {
    const planning = { executorSessionId: null, status: 'running' as const };
    expect(standingOf(run({ ...planning, plan: '# Plan' }), waiting('executing'))).toMatchObject({ isPlanning: true, canBeSteered: false });
    expect(standingOf(run({ ...planning, plan: null }), waiting('executing'))).toMatchObject({ isPlanning: true, canBeSteered: true });
  });

  it('says why the assessment has not begun', () => {
    const { notice, showsAgent } = standingOf(run({ status: 'queued', capacityWaitReason: 'preparing_secure_environment' }), undefined);
    expect(showsAgent).toBe(false);
    expect(notice).toEqual({ title: 'Waiting to start', text: 'It is being prepared and starts in a moment.' });
  });

  it.each([
    ['the runner', waiting('waiting_runner'), 'The runner is not connected', /runs on office\. It goes on when that runner is back/],
    ['credit', waiting('waiting_credits'), 'Your model has no credit left', /then goes on by itself/],
    ['the usage limit', waiting('waiting_prerequisite', { conditionReason: 'provider_quota_exhausted' }), 'The usage limit of your model is reached', /goes on by itself/],
    ['nothing but time', waiting('recovering', { blocked_meta: { code: 'closeout_pending' } }), 'Recovering automatically', /report is still being finished/],
  ])('says that it waits for %s', (_, agent, title, text) => {
    const { notice } = standingOf(run({ status: 'paused', pauseReason: 'system' }), agent);
    expect(notice?.title).toBe(title);
    expect(notice?.text).toMatch(text);
  });

  it('asks for help when the agent cannot go on, and gives the reason of the server', () => {
    const stuck = (blocked_meta?: Record<string, unknown>) =>
      standingOf(run({ status: 'paused', pauseReason: 'manual' }), waiting('waiting_prerequisite', { conditionReason: 'awaiting_user', blocked_meta }));

    expect(stuck({ userMessage: 'The model provider does not know this model.' }).notice).toEqual({
      title: 'The agent cannot go on by itself',
      text: 'The model provider does not know this model. Press “Continue” to let it try once more, or write to it in the workbench.',
    });
    expect(stuck().notice?.text).toMatch(/^The model gave an error that does not go away by itself\./);
  });

  it('knows that a broken-off agent is being replaced, which that agent does not', () => {
    const paused = run({ status: 'paused', pauseReason: 'system' });
    for (const gone of [session({ status: 'error', blocked_reason: 'error' }), session({ status: 'completed' })]) {
      const standing = standingOf(paused, gone);
      expect(standing.presentation.kind).toBe('recovering');
      expect(standing.notice?.title).toBe('Recovering automatically');
    }
    // An agent that works already is newer than the word of the assessment.
    expect(standingOf(paused, session({ status: 'running' })).notice).toBeNull();
    // One that was stopped by a person stays stopped.
    expect(standingOf(paused, session({ status: 'paused', pause_reason: 'manual' })).presentation.kind).toBe('stopped');
  });
});
