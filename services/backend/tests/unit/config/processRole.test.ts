import { describe, expect, it } from 'vitest';
import { resolveProcessRole } from '@/config/processRole';

describe('resolveProcessRole', () => {
  it('does everything when the environment says nothing', () => {
    expect(resolveProcessRole({})).toEqual({ appRole: 'worker', enableWorkers: true });
  });

  /* What docker-compose.yml sets. It once meant "accept assessments and never run them". */
  it('runs assessments when only ENABLE_WORKERS is set', () => {
    expect(resolveProcessRole({ ENABLE_WORKERS: true })).toEqual({ appRole: 'worker', enableWorkers: true });
  });

  it.each([
    [{ APP_ROLE: 'api' as const }, { appRole: 'api', enableWorkers: false }],
    [{ ENABLE_WORKERS: false }, { appRole: 'api', enableWorkers: false }],
    [{ APP_ROLE: 'worker' as const }, { appRole: 'worker', enableWorkers: true }],
    [{ APP_ROLE: 'worker' as const, ENABLE_WORKERS: false }, { appRole: 'worker', enableWorkers: false }],
  ])('splits when told to: %o', (env, expected) => {
    expect(resolveProcessRole(env)).toEqual(expected);
  });
});
