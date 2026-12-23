import { describe, expect, it, vi } from 'vitest';
import {
  ScopeVerificationGate,
  evaluateScopeVerification,
  scopeVerificationMessage,
} from '@/domains/security-ops/scopes/scopeVerificationGate';
import { ERROR_CODES } from '@/shared/errors';

type Row = { status?: string; verified: boolean | null; verificationMethod?: string | null };

const proven: Row = { verified: true, verificationMethod: 'dns_txt' };
const unproven: Row = { verified: false, verificationMethod: 'dns_txt' };
const privateRange: Row = { verified: true, verificationMethod: 'none' };
/** What the left join gives for a scope without targets. */
const noTargets: Row = { verified: null, verificationMethod: null };

/** Stands in for the one query of the gate: a row for each target of the scope. */
const createDb = (rows: Row[] | (() => Row[])) => {
  const calls = { select: 0 };
  const chain = {
    from: () => chain,
    leftJoin: () => chain,
    where: async () => (typeof rows === 'function' ? rows() : rows),
  };
  const db = {
    select: () => {
      calls.select += 1;
      return chain;
    },
  };
  return { db: db as never, calls };
};

const createFailingDb = () => createDb(() => {
  throw new Error('connection reset');
}).db;

describe('evaluateScopeVerification', () => {
  const evaluate = (targets: Row[], archived = false) =>
    evaluateScopeVerification({ archived, targets: targets.map((target) => ({ ...target, verified: target.verified === true })) });

  it.each([
    ['an archived scope whatever it has verified', evaluate([proven], true), 'archived'],
    ['a scope without targets', evaluate([]), 'no_target'],
    ['a scope whose targets are all unverified', evaluate([unproven, unproven]), 'unverified'],
    ['a private range beside a public target nobody has proven', evaluate([privateRange, unproven]), 'public_unverified'],
    ['a practice target beside a public target nobody has proven', evaluate([{ ...proven, verificationMethod: 'lab' }, unproven]), 'public_unverified'],
  ])('blocks %s', (_case, status, reason) => {
    expect(status).toEqual({ verified: false, reason });
  });

  it.each([
    ['one proven target, whatever else is still waiting', evaluate([unproven, proven, unproven])],
    ['a proof by file', evaluate([{ ...proven, verificationMethod: 'http_well_known' }, unproven])],
    ['private ranges on their own', evaluate([privateRange, privateRange])],
  ])('allows %s', (_case, status) => {
    expect(status).toEqual({ verified: true });
  });
});

describe('scopeVerificationMessage', () => {
  it('words the same rule per surface', () => {
    expect(scopeVerificationMessage('unverified', 'run')).toMatch(/before starting an assessment/i);
    expect(scopeVerificationMessage('unverified', 'assistant')).toMatch(/before using the assistant/i);
    expect(scopeVerificationMessage('public_unverified', 'run')).toMatch(/nobody has verified/i);
    expect(scopeVerificationMessage('no_target', 'assistant')).toMatch(/add a target/i);
    expect(scopeVerificationMessage('archived', 'run')).toMatch(/restore it to test/i);
    expect(scopeVerificationMessage('archived', 'assistant')).toMatch(/restore it to ask/i);
  });
});

describe('ScopeVerificationGate', () => {
  it('allows a scope with a verified target', async () => {
    const { db } = createDb([proven, unproven]);
    const gate = new ScopeVerificationGate(db);

    await expect(gate.check('scope-1')).resolves.toEqual({ verified: true });
    await expect(gate.assert('scope-1', 'assistant')).resolves.toBeUndefined();
  });

  it('throws a typed 403 for an unverified scope', async () => {
    const { db } = createDb([unproven]);
    const gate = new ScopeVerificationGate(db);

    await expect(gate.assert('scope-1', 'assistant')).rejects.toMatchObject({
      code: ERROR_CODES.SCOPE_TARGET_UNVERIFIED,
      httpStatus: 403,
      message: scopeVerificationMessage('unverified', 'assistant'),
    });
  });

  it('fails closed when the lookup throws', async () => {
    const gate = new ScopeVerificationGate(createFailingDb());

    await expect(gate.check('scope-1')).resolves.toEqual({
      verified: false,
      reason: 'lookup_failed',
    });
    await expect(gate.assert('scope-1', 'run')).rejects.toMatchObject({
      code: ERROR_CODES.SCOPE_TARGET_UNVERIFIED,
    });
  });

  it('treats a blank scope id as blocked without querying', async () => {
    const { db, calls } = createDb([proven]);
    const gate = new ScopeVerificationGate(db);

    await expect(gate.check('   ')).resolves.toEqual({ verified: false, reason: 'no_target' });
    expect(calls.select).toBe(0);
  });

  it('caches allowed results for the configured ttl', async () => {
    const { db, calls } = createDb([proven]);
    const gate = new ScopeVerificationGate(db, 60_000);

    await gate.check('scope-1');
    await gate.check('scope-1');

    expect(calls.select).toBe(1);
  });

  it('never caches a block, so verifying unblocks on the next check', async () => {
    let rows = [unproven];
    const { db, calls } = createDb(() => rows);
    const gate = new ScopeVerificationGate(db, 60_000);

    await expect(gate.check('scope-1')).resolves.toEqual({ verified: false, reason: 'unverified' });

    rows = [proven];
    await expect(gate.check('scope-1')).resolves.toEqual({ verified: true });
    expect(calls.select).toBe(2);
  });

  it('re-reads the database after invalidation so target removal takes effect', async () => {
    let rows = [proven];
    const { db } = createDb(() => rows);
    const gate = new ScopeVerificationGate(db, 60_000);

    await expect(gate.check('scope-1')).resolves.toEqual({ verified: true });

    rows = [noTargets];
    // Still cached as allowed until the target mutation invalidates it.
    await expect(gate.check('scope-1')).resolves.toEqual({ verified: true });

    gate.invalidate('scope-1');
    await expect(gate.check('scope-1')).resolves.toEqual({ verified: false, reason: 'no_target' });
  });

  it('stops a scope at once when it is archived', async () => {
    let rows: Row[] = [{ ...proven, status: 'active' }];
    const { db } = createDb(() => rows);
    const gate = new ScopeVerificationGate(db, 60_000);
    await expect(gate.check('scope-1')).resolves.toEqual({ verified: true });

    rows = [{ ...proven, status: 'archived' }];
    gate.invalidate('scope-1');

    await expect(gate.check('scope-1')).resolves.toEqual({ verified: false, reason: 'archived' });
  });

  it('expires the allow cache once the ttl elapses', async () => {
    let rows = [proven];
    const { db } = createDb(() => rows);
    const gate = new ScopeVerificationGate(db, 1_000);
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now');

    try {
      clock.mockReturnValue(now);
      await expect(gate.check('scope-1')).resolves.toEqual({ verified: true });

      rows = [unproven];
      clock.mockReturnValue(now + 1_001);
      await expect(gate.check('scope-1')).resolves.toEqual({ verified: false, reason: 'unverified' });
    } finally {
      clock.mockRestore();
    }
  });
});
