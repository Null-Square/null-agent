import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { describeIssues } from '@/shared/errors/describeIssues';

const schema = z.object({
  evidence: z.array(z.union([
    z.object({ path: z.string() }),
    z.object({
      kind: z.literal('http_exchange'),
      request: z.object({ url: z.string() }),
      response: z.object({ statusCode: z.number() }),
    }),
  ])),
});

const faultsOf = (input: unknown): string => {
  const parsed = schema.safeParse(input);
  return parsed.success ? '' : describeIssues(parsed.error);
};

describe('describeIssues', () => {
  it('names the field that is wrong', () => {
    expect(faultsOf({ evidence: 'none' })).toBe('evidence: Expected array, received string');
    expect(faultsOf(undefined)).toBe('(root): Required');
  });

  it('explains the form that was meant when a value may have several', () => {
    const exchange = { kind: 'http_exchange', request: { url: 'https://example.com' }, response: { status: 200 } };
    expect(faultsOf({ evidence: [{ path: 'a.txt' }, exchange] })).toBe('evidence.1.response.statusCode: Required');
    expect(faultsOf({ evidence: [{ file: 'a.txt' }] })).toBe('evidence.0.path: Required');
  });
});
