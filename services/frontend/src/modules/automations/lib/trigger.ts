import type { AutomationEventType, AutomationTriggerConfig } from '@/modules/security-ops/types';

/** `custom` is a cron pattern that the form has no fields for. It is kept exactly as written. */
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'interval' | 'custom';

/** What starts an automation, the way the form edits it. */
export interface TriggerDraft {
  kind: 'schedule' | 'event';
  frequency: Frequency;
  /** Days of the week, 0 is Sunday. */
  days: number[];
  dayOfMonth: number;
  /** "09:05", on the clock of `timezone`. */
  time: string;
  timezone: string;
  intervalHours: number;
  cron: string;
  eventType: AutomationEventType;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WORKING_DAYS = '1,2,3,4,5';

export const EVENT_LABELS: Record<AutomationEventType, string> = {
  asset_discovered: 'A new asset is found',
  finding_created: 'A new risk is found',
  finding_status_changed: 'The status of a risk changes',
  run_completed: 'An assessment finishes',
  runner_offline: 'A private runner goes offline',
};

export const localTimezone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const timezoneOptions = (current: string): string[] => [
  ...new Set([current, localTimezone(), 'UTC', ...Intl.supportedValuesOf('timeZone')]),
];

/** "1-5" and "1,3" to day numbers; null for anything a row of day buttons cannot show. */
const parseDays = (field: string): number[] | null => {
  const days = new Set<number>();
  for (const part of field.split(',')) {
    const [, from, to = from] = /^([0-7])(?:-([0-7]))?$/.exec(part) ?? [];
    if (from === undefined || Number(to) < Number(from)) return null;
    for (let day = Number(from); day <= Number(to); day += 1) days.add(day % 7);
  }
  return [...days].sort();
};

type CronFields = Pick<TriggerDraft, 'frequency' | 'cron'> & Partial<Pick<TriggerDraft, 'time' | 'days' | 'dayOfMonth'>>;

const parseCron = (cron: string): CronFields => {
  const [, minute, hour, dayOfMonth, dayOfWeek] = /^([0-5]?\d) ([01]?\d|2[0-3]) (\S+) \* (\S+)$/.exec(cron.trim()) ?? [];
  const custom = { frequency: 'custom', cron } as const;
  if (minute === undefined) return custom;
  const known = { cron, time: `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` };

  if (dayOfMonth === '*' && dayOfWeek === '*') return { ...known, frequency: 'daily' };
  if (dayOfMonth === '*') {
    const days = parseDays(dayOfWeek);
    return days ? { ...known, frequency: 'weekly', days } : custom;
  }
  const isDay = /^\d{1,2}$/.test(dayOfMonth) && Number(dayOfMonth) >= 1 && Number(dayOfMonth) <= 31;
  return isDay && dayOfWeek === '*' ? { ...known, frequency: 'monthly', dayOfMonth: Number(dayOfMonth) } : custom;
};

export const toDraft = (config?: AutomationTriggerConfig): TriggerDraft => {
  const draft: TriggerDraft = {
    kind: 'schedule',
    frequency: 'weekly',
    days: [1],
    dayOfMonth: 1,
    time: '09:00',
    timezone: localTimezone(),
    intervalHours: 24,
    cron: '0 9 * * 1',
    eventType: 'asset_discovered',
  };
  if (config?.type === 'event') return { ...draft, kind: 'event', eventType: config.eventType };
  if (config?.type === 'continuous') return { ...draft, frequency: 'interval', intervalHours: config.intervalMinutes / 60 };
  if (config?.type === 'scheduled') return { ...draft, ...parseCron(config.cron), timezone: config.timezone || 'UTC' };
  return draft;
};

const toCron = ({ frequency, time, days, dayOfMonth, cron }: TriggerDraft): string => {
  const [hour, minute] = time.split(':').map(Number);
  if (frequency === 'daily') return `${minute} ${hour} * * *`;
  if (frequency === 'weekly') return `${minute} ${hour} * * ${days.join(',')}`;
  if (frequency === 'monthly') return `${minute} ${hour} ${dayOfMonth} * *`;
  return cron.trim();
};

export const toTriggerConfig = (draft: TriggerDraft): AutomationTriggerConfig => {
  if (draft.kind === 'event') return { type: 'event', eventType: draft.eventType };
  if (draft.frequency === 'interval') {
    return { type: 'continuous', intervalMinutes: Math.max(1, Math.round(draft.intervalHours * 60)) };
  }
  return { type: 'scheduled', cron: toCron(draft), timezone: draft.timezone };
};

export const isComplete = (draft: TriggerDraft): boolean => {
  if (draft.kind === 'event') return true;
  if (draft.frequency === 'interval') return draft.intervalHours > 0;
  if (draft.frequency === 'custom') return draft.cron.trim() !== '';
  return draft.time !== '' && draft.days.length > 0;
};

const describeInterval = (minutes: number): string => {
  const [amount, unit] =
    minutes % 1440 === 0 ? [minutes / 1440, 'day'] : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
  return amount === 1 ? `Every ${unit}` : `Every ${amount} ${unit}s`;
};

const describeDays = (days: number[]): string => {
  if (days.length === 7) return 'Every day';
  if (days.join() === WORKING_DAYS) return 'Every weekday';
  return `Every ${new Intl.ListFormat('en').format(days.map((day) => DAY_NAMES[day]))}`;
};

/** "Every Monday at 9:00 AM (Europe/London)": what starts an automation, in one line. */
export const describeTrigger = (config: AutomationTriggerConfig): string => {
  if (config.type === 'event') return `When ${EVENT_LABELS[config.eventType].replace(/^./, (letter) => letter.toLowerCase())}`;
  if (config.type === 'continuous') return describeInterval(config.intervalMinutes);

  const draft = toDraft(config);
  if (draft.frequency === 'custom') return `Cron ${config.cron} (${draft.timezone})`;
  const days =
    draft.frequency === 'daily' ? 'Every day'
    : draft.frequency === 'weekly' ? describeDays(draft.days)
    : `On day ${draft.dayOfMonth} of every month`;
  const time = new Date(`2000-01-01T${draft.time}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${days} at ${time} (${draft.timezone})`;
};
