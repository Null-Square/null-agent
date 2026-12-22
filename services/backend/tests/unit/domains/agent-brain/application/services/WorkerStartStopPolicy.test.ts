import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkerStartStopPolicy } from '@/domains/agent-brain/application/services/WorkerStartStopPolicy';

describe('WorkerStartStopPolicy.startChildWorkers', () => {
  const recordStartRequestedAsync = vi.fn();
  const stoppedBecause: Record<string, string | null> = {};
  const sessions: Record<string, Record<string, unknown>> = {};

  const policy = new WorkerStartStopPolicy({
    sessionStore: {
      get: (id: string) => sessions[id],
      getOrHydrate: async (id: string) => sessions[id],
      recordStartRequestedAsync,
    },
    sessionRepository: {
      listChildSessionIds: async () => Object.keys(sessions),
      getBlockedReason: async (id: string) => stoppedBecause[id] ?? null,
      setBlockedReasonIfClear: vi.fn(),
    },
    events: { emit: vi.fn() },
    log: { warn: vi.fn() },
  } as never);

  beforeEach(() => {
    vi.clearAllMocks();
    recordStartRequestedAsync.mockResolvedValue(true);
    Object.keys(sessions).forEach((id) => delete sessions[id]);
    Object.keys(stoppedBecause).forEach((id) => delete stoppedBecause[id]);
  });

  it('starts the helpers that stopped together with the lead agent, and no others', async () => {
    Object.assign(sessions, { stopped: {}, outOfCredit: {}, done: { completed: true } });
    Object.assign(stoppedBecause, { stopped: 'user_paused', outOfCredit: 'credits_exhausted', done: 'user_paused' });

    await expect(policy.startChildWorkers('lead', 'user_paused')).resolves.toEqual(['stopped']);
    expect(recordStartRequestedAsync).toHaveBeenCalledTimes(1);
  });

  it.each([null, 'awaiting_user', 'aborted_by_user'])('leaves them alone when the lead agent stopped because of %s', async (reason) => {
    sessions.stopped = {};
    stoppedBecause.stopped = reason;

    await expect(policy.startChildWorkers('lead', reason)).resolves.toEqual([]);
    expect(recordStartRequestedAsync).not.toHaveBeenCalled();
  });
});
