import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunnerConnectionRegistry } from '@/domains/security-ops/runners/RunnerConnectionRegistry';
import { connectFakeRunner } from '../../../helpers/fakeRunner.helper';

const READ = { type: 'file_read', path: 'report.md' };
const readAnswer = { responseTypes: ['file_read_result'], timeoutMs: 5_000 };

describe('RunnerConnectionRegistry', () => {
  let registry: RunnerConnectionRegistry;

  beforeEach(() => {
    registry = new RunnerConnectionRegistry();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('knows who is connected', () => {
    const runner = connectFakeRunner(registry);
    expect(registry.isConnected('runner-1')).toBe(true);

    runner.loseConnection();
    expect(registry.isConnected('runner-1')).toBe(false);
    expect(runner.onLeave).toHaveBeenCalledExactlyOnceWith('lost');
  });

  it('hands an answer to whoever asked', async () => {
    const runner = connectFakeRunner(registry);
    const answer = registry.request('runner-1', READ, readAnswer);

    runner.say({ type: 'file_read_result', content: 'ok' });

    await expect(answer).resolves.toMatchObject({ type: 'file_read_result', content: 'ok' });
  });

  it('gives up on open requests when the runner leaves', async () => {
    const runner = connectFakeRunner(registry);
    const answer = registry.request('runner-1', READ, readAnswer);

    runner.loseConnection();

    await expect(answer).rejects.toThrow('runner_disconnected');
  });

  it('takes no answer from a runner that was not asked', async () => {
    const asked = connectFakeRunner(registry, 'runner-1');
    const other = connectFakeRunner(registry, 'runner-2');
    const answer = registry.request('runner-1', READ, readAnswer);
    const { requestId } = asked.lastRequest();

    other.say({ type: 'file_read_result', requestId, content: 'forged' });
    asked.say({ type: 'file_read_result', requestId, content: 'true' });

    await expect(answer).resolves.toMatchObject({ content: 'true' });
  });

  describe('when the same runner signs in again', () => {
    it('keeps the newer connection and tells the older one', async () => {
      const older = connectFakeRunner(registry);
      const answer = registry.request('runner-1', READ, readAnswer);
      const newer = connectFakeRunner(registry);

      await expect(answer).rejects.toThrow('runner_disconnected');
      expect(older.fake.close).toHaveBeenCalledWith(4000, expect.any(String));

      // The runner never left, so nothing has to wait for it.
      older.loseConnection();
      expect(older.onLeave).not.toHaveBeenCalled();
      expect(newer.onLeave).not.toHaveBeenCalled();
      expect(registry.isConnected('runner-1')).toBe(true);
    });

    it('takes no answer over the older connection', async () => {
      const older = connectFakeRunner(registry);
      const newer = connectFakeRunner(registry);
      const answer = registry.request('runner-1', READ, readAnswer);
      const { requestId } = newer.lastRequest();

      older.say({ type: 'file_read_result', requestId, content: 'old' });
      newer.say({ type: 'file_read_result', requestId, content: 'new' });

      await expect(answer).resolves.toMatchObject({ content: 'new' });
    });
  });

  describe('when a runner may no longer be there', () => {
    it('gives it no command and takes no answer, before it even says goodbye', async () => {
      const runner = connectFakeRunner(registry);
      const answer = registry.request('runner-1', READ, readAnswer);

      registry.revoke('runner-1');

      await expect(answer).rejects.toThrow('runner_disconnected');
      await expect(registry.request('runner-1', READ, readAnswer)).rejects.toThrow('runner_not_connected');
      expect(registry.isConnected('runner-1')).toBe(false);
      expect(runner.onLeave).toHaveBeenCalledExactlyOnceWith('revoked');
      expect(runner.fake.close).toHaveBeenCalledWith(4001, expect.any(String));

      runner.loseConnection();
      expect(runner.onLeave).toHaveBeenCalledOnce();
    });

    it('cuts it off when it does not say goodbye', () => {
      vi.useFakeTimers();
      const runner = connectFakeRunner(registry);

      registry.revoke('runner-1');
      expect(runner.fake.terminate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);

      expect(runner.fake.terminate).toHaveBeenCalledOnce();
    });

    it('leaves a runner alone that signed in with its new token meanwhile', () => {
      connectFakeRunner(registry, 'runner-1', 'new-token');

      registry.revoke('runner-1', 'old-token');

      expect(registry.isConnected('runner-1')).toBe(true);
    });
  });

  it('drops a runner that stopped answering', () => {
    vi.useFakeTimers();
    const silent = connectFakeRunner(registry, 'silent');
    const alive = connectFakeRunner(registry, 'alive');

    vi.advanceTimersByTime(60_000);
    registry.signOfLife('alive', alive.socket);
    registry.checkSignsOfLife(75_000);
    expect(silent.fake.ping).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(20_000);
    registry.checkSignsOfLife(75_000);
    expect(silent.fake.terminate).toHaveBeenCalledOnce();
    expect(alive.fake.terminate).not.toHaveBeenCalled();
    expect(alive.fake.ping).toHaveBeenCalledTimes(2);
  });

  it('says goodbye to all when the server stops, which is no outage of theirs', () => {
    const first = connectFakeRunner(registry, 'runner-1');
    const second = connectFakeRunner(registry, 'runner-2');

    registry.closeAll();
    first.loseConnection();
    second.loseConnection();

    expect(first.fake.close).toHaveBeenCalledWith(1001, expect.any(String));
    expect(second.fake.close).toHaveBeenCalledWith(1001, expect.any(String));
    expect(first.onLeave).not.toHaveBeenCalled();
    expect(second.onLeave).not.toHaveBeenCalled();
    expect(registry.connected()).toEqual([]);
  });
});
