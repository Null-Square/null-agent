import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { repeat } from '@/app/repeat';

describe('repeat', () => {
  const cleanups: Array<() => void> = [];
  const lifecycle = {
    track: (cleanup: () => void) => void cleanups.push(cleanup),
    trackInterval: (timer: NodeJS.Timeout) => void cleanups.push(() => clearInterval(timer)),
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.useRealTimers();
  });

  it('works at once when asked to, then at every turn, also after a round that failed', async () => {
    const work = vi.fn().mockRejectedValueOnce(new Error('database is restarting')).mockResolvedValue(undefined);
    repeat(lifecycle, { label: 'Test', everyMs: 1_000, firstAfterMs: 0 }, work);

    await vi.advanceTimersByTimeAsync(0);
    expect(work).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(work).toHaveBeenCalledTimes(3);
  });

  it('never starts a round while the last one is still going', async () => {
    let finish = () => {};
    const work = vi.fn(() => new Promise<void>((resolve) => {
      finish = resolve;
    }));
    repeat(lifecycle, { label: 'Test', everyMs: 1_000 }, work);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(work).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('stops with the process', async () => {
    const work = vi.fn(async () => undefined);
    repeat(lifecycle, { label: 'Test', everyMs: 1_000, firstAfterMs: 500 }, work);
    cleanups.splice(0).forEach((cleanup) => cleanup());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(work).not.toHaveBeenCalled();
  });
});
