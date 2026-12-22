import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const drizzleDirectory = path.resolve(process.cwd(), 'drizzle');

/** The baseline that every install since 3.2 has already run. Editing it changes nothing for them. */
const RELEASED_BASELINE_SHA256 = '7561f2964cfc55904109e897974c58338918e2fb456da7380056c7a1b4551c41';

describe('Null AI migrations', () => {
  it('lists every migration in the journal, in order, with its snapshot', () => {
    const tags = readdirSync(drizzleDirectory)
      .filter((file) => file.endsWith('.sql'))
      .map((file) => file.replace(/\.sql$/, ''))
      .sort();
    const journal = JSON.parse(
      readFileSync(path.join(drizzleDirectory, 'meta', '_journal.json'), 'utf8'),
    ) as { entries: Array<{ idx: number; tag: string; when: number }> };
    const snapshotFiles = readdirSync(path.join(drizzleDirectory, 'meta'))
      .filter((file) => file.endsWith('_snapshot.json'))
      .sort();

    expect(tags[0]).toBe('0000_baseline');
    expect(journal.entries.map(({ idx, tag }) => ({ idx, tag }))).toEqual(tags.map((tag, idx) => ({ idx, tag })));
    expect(snapshotFiles).toEqual(tags.map((tag) => `${tag.slice(0, 4)}_snapshot.json`));
    // drizzle skips a migration that is older than the last one it ran.
    const times = journal.entries.map((entry) => entry.when);
    expect(times).toEqual([...times].sort((left, right) => left - right));
  });

  it('leaves the released baseline as it was shipped', () => {
    const baseline = readFileSync(path.join(drizzleDirectory, '0000_baseline.sql'));
    expect(createHash('sha256').update(baseline).digest('hex')).toBe(RELEASED_BASELINE_SHA256);
  });

  it('keeps the database-owned finding lifecycle trigger in the baseline', () => {
    const baseline = readFileSync(path.join(drizzleDirectory, '0000_baseline.sql'), 'utf8');
    expect(baseline).toContain('CREATE TRIGGER findings_lifecycle_version_trigger');
  });
});
