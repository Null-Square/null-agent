import { describe, expect, it, vi } from 'vitest';

import type { SessionFlags } from '@/domains/agent-brain/domain/types';
import { pauseWorkOfRunner, RUNNER_RECHECK_MS } from '@/domains/security-ops/runners/pauseWorkOfRunner';
import { makeSession } from '../../../helpers/mockSession.helper';

const sessionOn = (id: string, runnerId: string | undefined, blockedReason?: string) =>
  makeSession({
    id,
    blockedReason,
    flags: {
      securityops: runnerId ? { executionTarget: 'scope_runner', runnerId } : { executionTarget: 'cloud' },
    } as SessionFlags,
  });

const setup = (...sessions: ReturnType<typeof sessionOn>[]) => {
  const sessionStore = {
    sessionsInTurn: vi.fn(() => sessions),
    get: vi.fn((id: string) => sessions.find((session) => session.id === id)),
    setAsync: vi.fn(async () => undefined),
    recordExecutionDeferredAsync: vi.fn(async () => undefined),
    abortCurrentTurnAsync: vi.fn(async () => true),
  };
  const events = { emit: vi.fn() };
  return {
    sessionStore,
    events,
    pause: (runnerId: string) => pauseWorkOfRunner({ sessionStore: sessionStore as never, events: events as never }, runnerId),
  };
};

describe('pauseWorkOfRunner', () => {
  it('stops who works on the runner that left, and nobody else', async () => {
    const working = sessionOn('working', 'runner-1');
    const { sessionStore, events, pause } = setup(
      working,
      sessionOn('elsewhere', 'runner-2'),
      sessionOn('on-this-computer', undefined),
      sessionOn('stopped-already', 'runner-1', 'user_paused'),
    );
    const before = Date.now();

    await pause('runner-1');

    expect(sessionStore.abortCurrentTurnAsync).toHaveBeenCalledExactlyOnceWith('working', 'runner_unavailable');
    expect(sessionStore.recordExecutionDeferredAsync).toHaveBeenCalledExactlyOnceWith(
      'working',
      'runner_unavailable',
      expect.any(Date),
      expect.stringContaining('runner-1'),
      undefined,
      { reason: 'runner_unavailable', meta: expect.objectContaining({ runnerId: 'runner-1' }) },
    );
    const [, , retryAt] = sessionStore.recordExecutionDeferredAsync.mock.calls[0] as unknown as [string, string, Date];
    expect(retryAt.getTime()).toBeGreaterThanOrEqual(before + RUNNER_RECHECK_MS);
    expect(working.blockedReason).toBe('runner_unavailable');
    expect(events.emit).toHaveBeenCalledExactlyOnceWith(
      'working',
      expect.objectContaining({ data: expect.objectContaining({ blocked_reason: 'runner_unavailable' }) }),
    );
  });

  it('stops everybody even if one of them cannot be written down', async () => {
    const { sessionStore, pause } = setup(sessionOn('first', 'runner-1'), sessionOn('second', 'runner-1'));
    sessionStore.recordExecutionDeferredAsync.mockRejectedValueOnce(new Error('database is restarting'));

    await pause('runner-1');

    expect(sessionStore.abortCurrentTurnAsync.mock.calls.map(([id]: unknown[]) => id)).toEqual(['first', 'second']);
  });
});
