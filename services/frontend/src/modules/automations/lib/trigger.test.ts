import { describe, expect, it } from 'vitest';
import type { AutomationTriggerConfig } from '@/modules/security-ops/types';
import { describeTrigger, toDraft, toTriggerConfig } from './trigger';

const cron = (pattern: string, timezone = 'Europe/London'): AutomationTriggerConfig => ({
  type: 'scheduled',
  cron: pattern,
  timezone,
});

describe('automation triggers', () => {
  it.each<[AutomationTriggerConfig, RegExp]>([
    [cron('30 2 * * *'), /^Every day at 2:30.AM \(Europe\/London\)$/],
    [cron('5 14 * * 1,4'), /^Every Monday and Thursday at 2:05.PM \(Europe\/London\)$/],
    [cron('0 9 15 * *', 'UTC'), /^On day 15 of every month at 9:00.AM \(UTC\)$/],
    [cron('*/10 9-17 * * 1-5'), /^Cron \*\/10 9-17 \* \* 1-5 \(Europe\/London\)$/],
    [{ type: 'continuous', intervalMinutes: 90 }, /^Every 90 minutes$/],
    [{ type: 'continuous', intervalMinutes: 1440 }, /^Every day$/],
    [{ type: 'event', eventType: 'finding_created' }, /^When a new risk is found$/],
  ])('reads %o back as it was saved, and in words', (config, words) => {
    expect(toTriggerConfig(toDraft(config))).toEqual(config);
    expect(describeTrigger(config)).toMatch(words);
  });

  it('reads a range of days as those days', () => {
    expect(toDraft(cron('0 9 * * 1-5')).days).toEqual([1, 2, 3, 4, 5]);
    expect(toDraft(cron('0 9 * * 5-7')).days).toEqual([0, 5, 6]);
    expect(describeTrigger(cron('0 9 * * 1-5'))).toMatch(/^Every weekday at/);
  });

  it.each(['0 9 * * MON', '0 9 * 2 *', '0 9 31,1 * *', '0 0 9 * * 1', '0 9 1 * 1', '0 9 * * 5-1'])(
    'leaves a pattern it has no fields for alone: %s',
    (pattern) => {
      const draft = toDraft(cron(pattern));
      expect(draft.frequency).toBe('custom');
      expect(toTriggerConfig(draft)).toEqual(cron(pattern));
    },
  );
});
