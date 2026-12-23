import { describe, expect, it } from 'vitest';
import { recommendLaunch } from './recommendLaunch';

const titleOf = (assetsCount: number, hasRisks: boolean) => recommendLaunch({ scopeName: 'Shop', assetsCount, hasRisks }).title;

describe('recommendLaunch', () => {
  it('finds first, then tests, then goes deeper', () => {
    expect(titleOf(0, false)).toBe('Map the attack surface');
    expect(titleOf(12, false)).toBe('Test what was found');
    expect(titleOf(12, true)).toBe('Start the next assessment');
  });

  it('tells the agent which scope it is about', () => {
    expect(recommendLaunch({ scopeName: 'Shop', assetsCount: 0, hasRisks: false }).goal).toMatch(/^Scope: Shop\nDiscover/);
  });
});
