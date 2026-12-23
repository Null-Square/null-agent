import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDuration } from './duration';

const START = '2026-01-01T10:00:00.000Z';

describe('formatDuration', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['2026-01-01T10:00:40.000Z', 'less than a minute'],
    ['2026-01-01T10:01:00.000Z', '1 minute'],
    ['2026-01-01T10:59:59.000Z', '59 minutes'],
    ['2026-01-01T11:00:00.000Z', '1 hour'],
    ['2026-01-01T12:05:00.000Z', '2 h 5 min'],
    ['2026-01-02T12:00:00.000Z', '26 hours'],
  ])('until %s is %s', (end, words) => {
    expect(formatDuration(START, end)).toBe(words);
  });

  it('counts until now while it goes on', () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T10:12:00.000Z') });
    expect(formatDuration(START, null)).toBe('12 minutes');
  });

  it('is nothing before the start', () => {
    expect(formatDuration(null, null)).toBeNull();
  });
});
