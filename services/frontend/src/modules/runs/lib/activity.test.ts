import { describe, expect, it } from 'vitest';
import type { RunActivitySummary } from '@/modules/security-ops/types';
import { axisEnd, formatMilliseconds, linesOf, phaseReason, sharesOf } from './activity';

const items = (counts: Record<string, number>) => Object.entries(counts).map(([key, count]) => ({ key, label: key, count, percentage: 0 }));

describe('sharesOf', () => {
  it('orders answers from good to bad and times from fast to slow, and leaves out what never happened', () => {
    const shares = sharesOf({
      statusCodes: items({ '5xx': 9, '2xx': 1, '3xx': 0 }),
      responseTimes: items({ '1_3s': 7, lt_100ms: 2 }),
      methods: items({ GET: 3 }),
      contentTypes: [],
    });

    expect(shares.map(({ title, shares: parts }) => [title, parts.map(({ label, count }) => `${label}: ${count}`)])).toEqual([
      ['Answers', ['Success (2xx): 1', 'Server error (5xx): 9']],
      ['Response times', ['Under 100 ms: 2', '1–3 s: 7']],
      ['Methods', ['GET: 3']],
    ]);
  });

  it('gathers the rare ones, so that the list stays short and still adds up', () => {
    const [methods] = sharesOf({
      statusCodes: [], responseTimes: [], contentTypes: [],
      methods: items({ GET: 50, POST: 20, PUT: 5, DELETE: 4, PATCH: 3, OPTIONS: 2 }),
    });

    expect(methods!.shares.map(({ label, count }) => [label, count])).toEqual([
      ['GET', 50], ['POST', 20], ['PUT', 5], ['DELETE', 4], ['Others', 5],
    ]);
  });
});

describe('linesOf', () => {
  const timeline = (hosts: string[]): RunActivitySummary['timeline'] => ({
    hosts,
    buckets: [0, 1].map((minute) => ({
      ts: `2026-04-02T10:0${minute}:00.000Z`,
      hosts: hosts.slice(minute).map((host, index) => ({ host, count: index + 1 })),
    })),
  });

  it('draws nothing where a host had no requests', () => {
    expect(linesOf(timeline(['a', 'b']))).toEqual([{ name: 'a', counts: [1, 0] }, { name: 'b', counts: [2, 1] }]);
  });

  it('gives four hosts a line of their own and the rest one together', () => {
    const lines = linesOf(timeline(['a', 'b', 'c', 'd', 'e', 'f']));

    expect(lines.map(({ name }) => name)).toEqual(['a', 'b', 'c', 'd', '2 other hosts']);
    expect(lines.at(-1)!.counts).toEqual([5 + 6, 4 + 5]);
    // One more host needs no word for the rest.
    expect(linesOf(timeline(['a', 'b', 'c', 'd', 'e'])).at(-1)!.name).toBe('e');
  });
});

describe('small words and numbers', () => {
  it('ends an axis at a round number that has a round half', () => {
    expect([0, 1, 2, 3, 5, 19, 21, 99, 101].map(axisEnd)).toEqual([2, 2, 2, 4, 10, 20, 40, 100, 200]);
  });

  it('writes a time as short as it can be read', () => {
    expect([48.4, 999, 1_250, 12_400].map(formatMilliseconds)).toEqual(['48 ms', '999 ms', '1.3 s', '12 s']);
  });

  it('explains why a phase was skipped, and shows a reason without words as it is', () => {
    expect(phaseReason('no_verified_target')).toBe('None of the targets is verified.');
    expect(phaseReason('something_else_happened')).toBe('something else happened');
  });
});
