import { describe, expect, it } from 'vitest';
import { formatMoment } from './formatDay';

const NOW = new Date(2026, 2, 17, 20, 15);

describe('formatMoment', () => {
  it('gives the time alone for today', () => {
    expect(formatMoment(new Date(2026, 2, 17, 9, 5), NOW)).toBe('09:05');
  });

  it('puts the day in front when it is another one, and the year when that is another one too', () => {
    expect(formatMoment(new Date(2026, 2, 16, 23, 59), NOW)).toMatch(/^(?=.*March)(?=.*16)(?!.*2026).*, 23:59$/u);
    expect(formatMoment(new Date(2025, 11, 31, 8, 0), NOW)).toMatch(/^(?=.*December)(?=.*31)(?=.*2025).*, 08:00$/u);
  });
});
