import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

import { setupTestDb } from '../../helpers/testDb';
import { auditLogs, organizationMembers, organizations, scopes, scopeTargets, users } from '@/db/schema';
import { RecheckTargetProofs } from '@/domains/security-ops/scopes/RecheckTargetProofs';
import { ScopeBoundaryService } from '@/domains/security-ops/scopes/ScopeBoundaryService';
import { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import { ScopeVerificationGate } from '@/domains/security-ops/scopes/scopeVerificationGate';
import type { StandingProof, VerificationCheck } from '@/domains/security-ops/scopes/verificationChecks';

const { lookForProof } = vi.hoisted(() => ({ lookForProof: vi.fn() }));
vi.mock('@/domains/security-ops/scopes/verificationChecks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/domains/security-ops/scopes/verificationChecks')>()),
  lookForProof,
}));

const FOUND: VerificationCheck = { verified: true, reason: 'verified', message: 'Found.' };
const MISSING: VerificationCheck = { verified: false, reason: 'not_found', message: 'Not there yet.' };
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const maybeDescribe = process.env.TEST_DATABASE_URL ? describe : describe.skip;

maybeDescribe('verifying targets (integration)', () => {
  let harness: NonNullable<Awaited<ReturnType<typeof setupTestDb>>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let organizationId: string;
  let userId: string;
  let scopeId: string;
  let service: ScopeService;

  const readTarget = async (value: string) =>
    (await db.select().from(scopeTargets).where(eq(scopeTargets.scopeId, scopeId)))
      .find((row: { value: string }) => row.value === value);

  const insertTarget = async (values: Partial<typeof scopeTargets.$inferInsert>) => {
    const [row] = await db
      .insert(scopeTargets)
      .values({ scopeId, type: 'domain', value: 'example.com', verificationToken: randomUUID(), ...values })
      .returning();
    return row;
  };

  const provenTarget = (value: string, values: Partial<typeof scopeTargets.$inferInsert> = {}) =>
    insertTarget({ value, verified: true, verifiedAt: new Date(), verificationMethod: 'dns_txt', ...values });

  /** The proofs that are published: `method host`. */
  const publish = (...published: string[]) => {
    lookForProof.mockImplementation(async ({ method, host }: StandingProof) =>
      published.includes(`${method} ${host}`) ? FOUND : MISSING);
  };

  beforeAll(async () => {
    harness = (await setupTestDb())!;
    db = harness.db;
    service = new ScopeService(db);
  });

  afterAll(async () => {
    await harness?.dispose();
  });

  beforeEach(async () => {
    lookForProof.mockReset();
    publish();
    vi.stubEnv('NULL_AI_PRIVATE_NETWORKS', '10.0.0.0/8');
    // Each test looks at every scope in the database; leave only its own.
    await db.delete(scopeTargets);
    const slug = `verify-${randomUUID()}`;
    userId = randomUUID();
    await db.insert(users).values({ id: userId, email: `${slug}@example.com`, password_hash: 'test' });
    [{ id: organizationId }] = await db
      .insert(organizations)
      .values({ name: 'Verification', slug })
      .returning({ id: organizations.id });
    await db.insert(organizationMembers).values({ organizationId, userId, role: 'admin' });
    [{ id: scopeId }] = await db
      .insert(scopes)
      .values({ organizationId, name: 'Shop' })
      .returning({ id: scopes.id });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('adding a target', () => {
    it('asks for a DNS record for a domain, unless the person chose a file', async () => {
      const byDns = await service.addTarget(scopeId, { type: 'domain', value: 'https://www.Example.com/shop' });
      expect(byDns).toMatchObject({ value: 'example.com', verified: false, verificationMethod: 'dns_txt' });
      expect(byDns.verificationToken).toMatch(/^[0-9a-f]{32}$/);

      const byFile = await service.addTarget(scopeId, {
        type: 'domain',
        value: 'api.example.com',
        verificationMethod: 'http_well_known',
      });
      expect(byFile).toMatchObject({ verified: false, verificationMethod: 'http_well_known' });
    });

    it('takes a private range that the person named, and one public address with a file to publish', async () => {
      expect(await service.addTarget(scopeId, { type: 'cidr', value: '10.0.0.0/16' })).toMatchObject({
        verified: true,
        verificationMethod: 'none',
        verificationToken: null,
      });
      expect(await service.addTarget(scopeId, { type: 'cidr', value: '8.8.8.8' })).toMatchObject({
        value: '8.8.8.8/32',
        verified: false,
        verificationMethod: 'http_well_known',
        verificationToken: expect.any(String),
      });
    });

    it.each([
      ['8.8.8.0/24', /cannot check who controls a whole public range/],
      ['0.0.0.0/0', /reserved for special use/],
      ['127.0.0.1', /reserved for special use/],
      ['169.254.169.254', /reserved for special use/],
      ['192.168.1.0/24', /private network.*Name it in NULL_AI_PRIVATE_NETWORKS/],
    ])('refuses %s, which nobody could ever verify', async (value, reason) => {
      await expect(service.addTarget(scopeId, { type: 'cidr', value })).rejects.toThrow(reason);
      expect(await readTarget(value)).toBeUndefined();
    });

    it('refuses a target twice, and a second company in one scope', async () => {
      await service.addTarget(scopeId, { type: 'domain', value: 'example.com' });
      await expect(service.addTarget(scopeId, { type: 'domain', value: 'EXAMPLE.com' }))
        .rejects.toMatchObject({ httpStatus: 409, message: 'example.com is already a target of this scope.' });
      await expect(service.addTarget(scopeId, { type: 'domain', value: 'other-company.com' }))
        .rejects.toThrow(/holds one domain and the names under it/);
    });

    it('rests a subdomain on the DNS record of the domain above it', async () => {
      const parent = await provenTarget('example.com');
      expect(await service.addTarget(scopeId, { type: 'domain', value: 'api.example.com' })).toMatchObject({
        verified: true,
        verificationMethod: 'dns_txt',
        verificationToken: parent.verificationToken,
        proofDomain: 'example.com',
      });
      // One further down rests on the same record, not on the target in between.
      expect(await service.addTarget(scopeId, { type: 'domain', value: 'v2.api.example.com' })).toMatchObject({
        verified: true,
        proofDomain: 'example.com',
      });
    });

    it.each(['http_well_known', 'lab', null])(
      'lets a subdomain prove itself when the domain above it was verified by %s',
      async (verificationMethod) => {
        const parent = await provenTarget('example.com', { verificationMethod });
        const child = await service.addTarget(scopeId, { type: 'domain', value: 'api.example.com' });
        expect(child).toMatchObject({ verified: false, verificationMethod: 'dns_txt', proofDomain: null });
        expect(child.verificationToken).not.toBe(parent.verificationToken);
      },
    );
  });

  describe('verifying a target', () => {
    const reaches = async (host: string) =>
      (await new ScopeBoundaryService(db).decideTarget(scopeId, host)).decision.allowed;

    it('covers every subdomain with a DNS record, those already waiting too', async () => {
      const domain = await service.addTarget(scopeId, { type: 'domain', value: 'example.com' });
      await service.addTarget(scopeId, { type: 'domain', value: 'api.example.com' });
      await service.addTarget(scopeId, { type: 'cidr', value: '8.8.8.8' });

      expect(await service.verifyTarget(scopeId, domain.id)).toEqual(MISSING);
      expect(await reaches('example.com')).toBe(false);

      publish('dns_txt example.com');
      expect(await service.verifyTarget(scopeId, domain.id)).toEqual(FOUND);

      expect(await readTarget('example.com')).toMatchObject({ verified: true, verificationMethod: 'dns_txt', proofDomain: null });
      expect(await readTarget('api.example.com')).toMatchObject({ verified: true, proofDomain: 'example.com' });
      expect(await readTarget('8.8.8.8/32')).toMatchObject({ verified: false });
      expect(await reaches('vpn.example.com')).toBe(true);
    });

    it('covers one host with a file, and its subdomains once a DNS record is there', async () => {
      const domain = await service.addTarget(scopeId, { type: 'domain', value: 'example.com' });
      await service.addTarget(scopeId, { type: 'domain', value: 'api.example.com' });

      publish('http_well_known example.com');
      await service.verifyTarget(scopeId, domain.id, 'http_well_known');
      expect(await reaches('example.com')).toBe(true);
      expect(await reaches('www.example.com')).toBe(true);
      expect(await reaches('api.example.com')).toBe(false);
      expect(await service.isAssetInScope(scopeId, 'domain', 'vpn.example.com')).toBe(false);

      // Asked to cover more before the record is published: nothing is lost.
      expect(await service.verifyTarget(scopeId, domain.id, 'dns_txt')).toEqual(MISSING);
      expect(await readTarget('example.com')).toMatchObject({ verified: true, verificationMethod: 'http_well_known' });

      publish('dns_txt example.com');
      await service.verifyTarget(scopeId, domain.id, 'dns_txt');
      expect(await reaches('api.example.com')).toBe(true);
      expect(await readTarget('api.example.com')).toMatchObject({ verified: true, proofDomain: 'example.com' });

      // Already the widest proof there is: a file cannot narrow it again.
      lookForProof.mockClear();
      await service.verifyTarget(scopeId, domain.id, 'http_well_known');
      expect(lookForProof).not.toHaveBeenCalled();
      expect(await readTarget('example.com')).toMatchObject({ verificationMethod: 'dns_txt' });
    });

    it('takes a practice target by its exact name, without covering anything under it', async () => {
      vi.stubEnv('NULL_AI_LAB_TARGETS', 'juice-shop.lab');
      const shop = await service.addTarget(scopeId, { type: 'domain', value: 'juice-shop.lab' });
      expect(shop).toMatchObject({ verified: true, verificationMethod: 'lab', verificationToken: null });
      const below = await service.addTarget(scopeId, { type: 'domain', value: 'api.juice-shop.lab' });
      expect(below).toMatchObject({ verified: false, verificationMethod: 'dns_txt' });

      // Added before its name was listed.
      await db.update(scopeTargets).set({ verified: false, verificationMethod: 'dns_txt' }).where(eq(scopeTargets.id, shop.id));
      publish('lab juice-shop.lab');
      await service.verifyTarget(scopeId, shop.id, 'http_well_known');

      expect(await readTarget('juice-shop.lab')).toMatchObject({ verified: true, verificationMethod: 'lab' });
      expect(await reaches('juice-shop.lab')).toBe(true);
      expect(await reaches('admin.juice-shop.lab')).toBe(false);
    });

    it('checks one public address with a file, whatever method is asked for', async () => {
      const address = await service.addTarget(scopeId, { type: 'cidr', value: '8.8.8.8' });
      publish('http_well_known 8.8.8.8/32');
      await service.verifyTarget(scopeId, address.id, 'dns_txt');
      expect(await readTarget('8.8.8.8/32')).toMatchObject({ verified: true, verificationMethod: 'http_well_known' });
    });

    it('says what to do about a public range from an older version', async () => {
      const range = await insertTarget({ type: 'cidr', value: '8.8.8.0/24', verificationMethod: 'manual_review' });
      expect(await service.verifyTarget(scopeId, range.id)).toMatchObject({
        verified: false,
        reason: 'invalid',
        message: expect.stringContaining('add each address on its own'),
      });
    });

    it('keeps a subdomain on the DNS record when the domain itself leaves the scope', async () => {
      const parent = await provenTarget('example.com');
      await service.addTarget(scopeId, { type: 'domain', value: 'api.example.com' });
      await service.removeTarget(scopeId, parent.id);
      expect(await reaches('api.example.com')).toBe(true);
      expect(await reaches('example.com')).toBe(false);
    });
  });

  describe('what may be tested', () => {
    const check = () => new ScopeVerificationGate(db).check(scopeId);

    it('does not let a private range open the way to a public target nobody proved', async () => {
      expect(await check()).toEqual({ verified: false, reason: 'no_target' });
      await insertTarget({ value: 'example.com', verificationMethod: 'dns_txt' });
      expect(await check()).toEqual({ verified: false, reason: 'unverified' });

      const range = await service.addTarget(scopeId, { type: 'cidr', value: '10.0.0.0/16' });
      expect(await check()).toEqual({ verified: false, reason: 'public_unverified' });

      await db.update(scopeTargets).set({ verified: true }).where(eq(scopeTargets.value, 'example.com'));
      await insertTarget({ value: 'api.example.com', verificationMethod: 'dns_txt' });
      expect(await check()).toEqual({ verified: true });

      await db.delete(scopeTargets).where(eq(scopeTargets.type, 'domain'));
      expect(range.verified).toBe(true);
      expect(await check()).toEqual({ verified: true });
    });

    it('stops at once when the scope is archived', async () => {
      await provenTarget('example.com');
      await db.update(scopes).set({ status: 'archived' }).where(eq(scopes.id, scopeId));
      expect(await check()).toEqual({ verified: false, reason: 'archived' });
    });
  });

  describe('looking at proofs again', () => {
    const start = new Date('2026-03-01T08:00:00Z');
    let told: Array<{ userId: string; title: string; message: string; link?: string | null }>;

    const recheckAt = (now: Date) =>
      new RecheckTargetProofs(db, {
        now: () => now,
        notify: async (message) => {
          told.push(message);
          return null;
        },
      }).run();

    beforeEach(() => {
      told = [];
    });

    it('asks once a day, and once for a domain with all the names that rest on it', async () => {
      const parent = await provenTarget('example.com', { verifiedAt: start });
      for (const value of ['api.example.com', 'shop.example.com']) {
        await provenTarget(value, { verifiedAt: start, verificationToken: parent.verificationToken, proofDomain: 'example.com' });
      }
      await provenTarget('10.0.0.0/16', { type: 'cidr', verifiedAt: start, verificationMethod: 'none', verificationToken: null });
      publish('dns_txt example.com', 'none 10.0.0.0/16');

      expect(await recheckAt(new Date(start.getTime() + 23 * HOUR))).toEqual({ checked: 0, missing: 0, lapsed: 0 });
      const later = new Date(start.getTime() + 25 * HOUR);
      expect(await recheckAt(later)).toEqual({ checked: 2, missing: 0, lapsed: 0 });
      expect(lookForProof).toHaveBeenCalledTimes(2);
      expect(lookForProof).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'dns_txt', host: 'example.com', token: parent.verificationToken }),
      );
      expect(lookForProof).toHaveBeenCalledWith(expect.objectContaining({ method: 'none', host: '10.0.0.0/16' }));
      expect((await readTarget('shop.example.com')).proofCheckedAt).toEqual(later);
      expect(told).toEqual([]);
    });

    it('says once what is missing and until when, then stops testing and says that too', async () => {
      const parent = await provenTarget('example.com', { verifiedAt: start });
      await provenTarget('api.example.com', { verifiedAt: start, verificationToken: parent.verificationToken, proofDomain: 'example.com' });
      const firstMissing = new Date(start.getTime() + 2 * DAY);

      expect(await recheckAt(firstMissing)).toEqual({ checked: 1, missing: 1, lapsed: 0 });
      expect(told).toEqual([
        expect.objectContaining({
          userId,
          link: `/scopes/${scopeId}`,
          title: 'Proof of ownership missing for example.com',
          message:
            'The TXT record at _nullsquare-verify.example.com is gone or has changed. '
            + `Set it to ns-verify=${parent.verificationToken} by 17 March 2026, or Null AI stops testing example.com and 1 more target.`,
        }),
      ]);
      expect(await readTarget('api.example.com')).toMatchObject({ verified: true, proofMissingSince: firstMissing });

      for (let day = 1; day < 14; day += 1) await recheckAt(new Date(firstMissing.getTime() + day * DAY));
      expect(told).toHaveLength(1);
      expect(await readTarget('example.com')).toMatchObject({ verified: true });

      expect(await recheckAt(new Date(firstMissing.getTime() + 14 * DAY))).toEqual({ checked: 1, missing: 0, lapsed: 1 });
      expect(told).toHaveLength(2);
      expect(told[1]).toMatchObject({
        title: 'example.com is no longer verified',
        message: expect.stringContaining('since 3 March 2026. Null AI no longer tests example.com and 1 more target.'),
      });
      for (const value of ['example.com', 'api.example.com']) {
        expect(await readTarget(value)).toMatchObject({
          verified: false,
          verifiedAt: null,
          verificationMethod: 'dns_txt',
          proofDomain: null,
          proofMissingSince: null,
        });
      }
      const lines = await db.select().from(auditLogs).where(eq(auditLogs.organizationId, organizationId));
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({
        action: 'scope.target_verification_lapsed',
        actorType: 'system',
        metadata: { missingSince: firstMissing.toISOString() },
      });
    });

    it('forgets the warning when the proof is back, at the next look or when someone asks', async () => {
      const target = await provenTarget('example.com', { verifiedAt: start });
      await recheckAt(new Date(start.getTime() + 2 * DAY));
      expect((await readTarget('example.com')).proofMissingSince).not.toBeNull();

      // Asked too early: still missing, still verified until the date.
      expect(await service.verifyTarget(scopeId, target.id)).toEqual(MISSING);
      expect(await readTarget('example.com')).toMatchObject({ verified: true });

      publish('dns_txt example.com');
      expect(await service.verifyTarget(scopeId, target.id)).toEqual(FOUND);
      expect((await readTarget('example.com')).proofMissingSince).toBeNull();
    });

    it('does not count a resolver or a site that does not answer', async () => {
      await provenTarget('example.com', { verifiedAt: start });
      for (const reason of ['transient', 'unreachable'] as const) {
        lookForProof.mockResolvedValue({ verified: false, reason, message: 'No answer.' });
        expect(await recheckAt(new Date(start.getTime() + 40 * DAY))).toEqual({ checked: 0, missing: 0, lapsed: 0 });
      }
      expect(await readTarget('example.com')).toMatchObject({ verified: true, proofMissingSince: null, proofCheckedAt: null });
      expect(told).toEqual([]);
    });

    it('leaves archived scopes alone', async () => {
      await provenTarget('example.com', { verifiedAt: start });
      await db.update(scopes).set({ status: 'archived' }).where(eq(scopes.id, scopeId));
      await recheckAt(new Date(start.getTime() + 5 * DAY));
      expect(lookForProof).not.toHaveBeenCalled();
    });

    it('names the setting when a practice target is no longer listed', async () => {
      await provenTarget('juice-shop.lab', { verifiedAt: start, verificationMethod: 'lab' });
      await recheckAt(new Date(start.getTime() + 2 * DAY));
      expect(told[0]?.message).toContain('juice-shop.lab is no longer listed in NULL_AI_LAB_TARGETS. List it there again by');
    });
  });

  it('moves the rows of an older version: a record passes on, a file and a review nobody gave do not', async () => {
    const update = readFileSync(
      path.resolve(__dirname, '../../../drizzle/0002_proofs_reach_only_what_they_prove.sql'),
      'utf8',
    );
    const client = await harness.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('CREATE SCHEMA before_0002');
      await client.query('SET LOCAL search_path TO before_0002');
      await client.query('CREATE TABLE scope_targets (LIKE public.scope_targets INCLUDING DEFAULTS)');
      await client.query(
        'ALTER TABLE scope_targets DROP COLUMN proof_domain, DROP COLUMN proof_checked_at, DROP COLUMN proof_missing_since',
      );
      const old = async (scope: string, type: string, value: string, verified: boolean, method: string, token: string | null) =>
        client.query(
          `INSERT INTO scope_targets (scope_id, type, value, verified, verified_at, verification_method, verification_token)
           VALUES ($1, $2, $3, $4, CASE WHEN $4 THEN now() END, $5, $6)`,
          [scope, type, value, verified, method, token],
        );
      const [byRecord, byFile] = [randomUUID(), randomUUID()];
      await old(byRecord, 'domain', 'example.com', true, 'dns_txt', 'parent-token');
      await old(byRecord, 'domain', 'api.example.com', true, 'none', null);
      await old(byRecord, 'domain', 'notexample.com', true, 'none', null);
      await old(byRecord, 'cidr', '10.0.0.0/16', true, 'none', null);
      await old(byRecord, 'cidr', '8.8.8.8/32', false, 'manual_review', null);
      await old(byRecord, 'cidr', '8.8.8.0/24', false, 'manual_review', null);
      await old(byFile, 'domain', 'example.org', true, 'http_well_known', 'file-token');
      await old(byFile, 'domain', 'api.example.org', true, 'none', null);

      for (const statement of update.split('--> statement-breakpoint')) await client.query(statement);

      const { rows } = await client.query(
        'SELECT value, verified, verification_method AS method, verification_token AS token, proof_domain AS proof FROM scope_targets',
      );
      const byValue = Object.fromEntries(rows.map(({ value, ...row }) => [value, row]));
      const ownToken = expect.stringMatching(/^[0-9a-f]{32}$/);
      expect(byValue).toEqual({
        'example.com': { verified: true, method: 'dns_txt', token: 'parent-token', proof: null },
        'api.example.com': { verified: true, method: 'dns_txt', token: 'parent-token', proof: 'example.com' },
        'notexample.com': { verified: false, method: 'dns_txt', token: ownToken, proof: null },
        '10.0.0.0/16': { verified: true, method: 'none', token: null, proof: null },
        '8.8.8.8/32': { verified: false, method: 'http_well_known', token: ownToken, proof: null },
        '8.8.8.0/24': { verified: false, method: 'manual_review', token: null, proof: null },
        'example.org': { verified: true, method: 'http_well_known', token: 'file-token', proof: null },
        'api.example.org': { verified: false, method: 'dns_txt', token: ownToken, proof: null },
      });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
