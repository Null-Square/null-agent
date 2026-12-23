import { randomUUID } from 'crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

import { setupTestDb } from '../../helpers/testDb';
import {
  assets,
  automations,
  inventoryComponents,
  organizations,
  runs,
  scopeExclusions,
  scopes,
  scopeTargets,
  users,
} from '@/db/schema';
import { AutomationService } from '@/domains/security-ops/automations/AutomationService';
import { RefreshFingerprintJob } from '@/domains/security-ops/components/RefreshFingerprintJob';
import { OrganizationService } from '@/domains/security-ops/organization/OrganizationService';
import { RunService } from '@/domains/security-ops/runs/RunService';
import { ScopeArchiveService } from '@/domains/security-ops/scopes/ScopeArchiveService';
import { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import { ScopeVerificationGate } from '@/domains/security-ops/scopes/scopeVerificationGate';

const maybeDescribe = process.env.TEST_DATABASE_URL ? describe : describe.skip;

maybeDescribe('archiving a scope (integration)', () => {
  let harness: NonNullable<Awaited<ReturnType<typeof setupTestDb>>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let organizationId: string;
  let userId: string;
  let scopeId: string;
  let otherScopeId: string;

  const insertScope = async (name: string, target: string): Promise<string> => {
    const [scope] = await db.insert(scopes).values({ organizationId, userId, name }).returning({ id: scopes.id });
    await db.insert(scopeTargets).values({ scopeId: scope.id, type: 'domain', value: target, verified: true });
    return scope.id;
  };

  const insertRun = async (values: Record<string, unknown> = {}) => {
    const [run] = await db
      .insert(runs)
      .values({ organizationId, scopeId, userId, goal: 'Assess the shop', status: 'running', ...values })
      .returning();
    return run;
  };

  const insertAutomation = async (values: Record<string, unknown> = {}) => {
    const [automation] = await db
      .insert(automations)
      .values({
        organizationId,
        scopeId,
        createdBy: userId,
        name: 'Nightly check',
        goal: 'Look again',
        triggerType: 'continuous',
        triggerConfig: { type: 'continuous', intervalMinutes: 60 },
        nextRunAt: new Date(Date.now() - 1_000),
        ...values,
      })
      .returning();
    return automation;
  };

  const readAutomation = async (id: string) => (await db.select().from(automations).where(eq(automations.id, id)))[0];
  const readRunStatus = async (id: string) => (await db.select().from(runs).where(eq(runs.id, id)))[0].status;

  const createRunService = () => new RunService(db, new OrganizationService(db), new ScopeService(db));

  beforeAll(async () => {
    harness = (await setupTestDb())!;
    db = harness.db;
  });

  afterAll(async () => {
    await harness?.dispose();
  });

  beforeEach(async () => {
    userId = randomUUID();
    const slug = `scope-archive-${randomUUID()}`;
    await db.insert(users).values({ id: userId, email: `${slug}@example.com`, password_hash: 'test' });
    [{ id: organizationId }] = await db
      .insert(organizations)
      .values({ name: 'Scope archive', slug })
      .returning({ id: organizations.id });
    scopeId = await insertScope('Shop', 'shop.example.com');
    otherScopeId = await insertScope('Blog', 'blog.example.com');
  });

  it('closes the door, switches automations off and stops running assessments', async () => {
    const gate = new ScopeVerificationGate(db);
    const runService = createRunService();
    const live = await insertRun();
    const waiting = await insertRun({ status: 'awaiting_approval' });
    const finished = await insertRun({ status: 'completed' });
    const elsewhere = await insertRun({ scopeId: otherScopeId });
    const automation = await insertAutomation();
    const otherAutomation = await insertAutomation({ scopeId: otherScopeId });
    await expect(gate.check(scopeId)).resolves.toEqual({ verified: true });

    const archive = new ScopeArchiveService(
      db,
      async ({ organizationId: orgId, runId }) => {
        // By the time a run is stopped, nothing may start in the scope again.
        await expect(gate.check(scopeId)).resolves.toEqual({ verified: false, reason: 'archived' });
        await runService.cancel(orgId, runId);
      },
      gate,
    );
    await expect(archive.archive(organizationId, scopeId)).resolves.toEqual({
      automationsTurnedOff: 1,
      runsCancelled: 2,
    });

    expect(await readRunStatus(live.id)).toBe('cancelled');
    expect(await readRunStatus(waiting.id)).toBe('cancelled');
    expect(await readRunStatus(finished.id)).toBe('completed');
    expect(await readRunStatus(elsewhere.id)).toBe('running');
    expect(await readAutomation(automation.id)).toMatchObject({ isActive: false, nextRunAt: null });
    expect(await readAutomation(otherAutomation.id)).toMatchObject({ isActive: true });

    const scopeService = new ScopeService(db);
    expect((await scopeService.list(organizationId)).map((scope) => scope.id)).toEqual([otherScopeId]);
    expect((await scopeService.list(organizationId, { includeArchived: true })).map((scope) => scope.id).sort())
      .toEqual([scopeId, otherScopeId].sort());
    await expect(scopeService.getScopeContext(scopeId)).resolves.toMatchObject({ archived: true });
  });

  it('stays archived when a run does not stop cleanly', async () => {
    await insertRun();
    const archive = new ScopeArchiveService(db, vi.fn().mockRejectedValue(new Error('did not settle')));

    await expect(archive.archive(organizationId, scopeId)).resolves.toMatchObject({ runsCancelled: 1 });
    await expect(new ScopeVerificationGate(db).check(scopeId)).resolves.toMatchObject({ reason: 'archived' });
  });

  it('brings the scope back without its automations', async () => {
    const automation = await insertAutomation();
    const archive = new ScopeArchiveService(db, vi.fn());
    const automationService = new AutomationService({ db });
    await archive.archive(organizationId, scopeId);

    await expect(automationService.toggleActive(organizationId, automation.id)).rejects.toThrow(/scope is archived/i);

    await archive.restore(organizationId, scopeId);

    await expect(new ScopeVerificationGate(db).check(scopeId)).resolves.toEqual({ verified: true });
    expect(await readAutomation(automation.id)).toMatchObject({ isActive: false });
    await expect(automationService.toggleActive(organizationId, automation.id)).resolves.toMatchObject({ isActive: true });
  });

  it('does not touch another organization\'s scope', async () => {
    const archive = new ScopeArchiveService(db, vi.fn());
    await expect(archive.archive(randomUUID(), scopeId)).rejects.toThrow(/not found/i);
    await expect(new ScopeVerificationGate(db).check(scopeId)).resolves.toEqual({ verified: true });
  });

  it('keeps a cancelled run cancelled when its worker reports late', async () => {
    const runService = createRunService();
    const run = await insertRun();
    const reader = createRunService() as unknown as {
      updateRunStatus: (row: unknown, status: string) => Promise<{ status: string }>;
    };
    await runService.cancel(organizationId, run.id);

    // The worker still holds the row as it was before the cancel.
    await expect(reader.updateRunStatus(run, 'completed')).resolves.toMatchObject({ status: 'cancelled' });
    expect(await readRunStatus(run.id)).toBe('cancelled');
  });

  describe('background re-reads', () => {
    const insertStaleAsset = async (value: string, assetScopeId = scopeId) => {
      const [asset] = await db
        .insert(assets)
        .values({
          organizationId,
          scopeId: assetScopeId,
          userId,
          kind: 'domain',
          value,
          evidence: [{ path: 'evidence.txt' }],
        })
        .returning({ id: assets.id });
      await db.insert(inventoryComponents).values({
        organizationId,
        assetId: asset.id,
        ecosystem: 'generic',
        componentKey: 'nginx',
        displayName: 'nginx',
        lastConfirmedAt: new Date('2020-01-01T00:00:00Z'),
      });
    };

    it('asks only hosts that a scope in use allows, and an unanswered one only once', async () => {
      await insertStaleAsset('www.shop.example.com');
      await insertStaleAsset('admin.shop.example.com');
      await insertStaleAsset('blog.example.com', otherScopeId);
      await db.insert(scopeExclusions).values({
        scopeId,
        type: 'domain',
        value: 'admin.shop.example.com',
        createdByUserId: userId,
      });
      await new ScopeArchiveService(db, vi.fn()).archive(organizationId, otherScopeId);

      const asked: string[] = [];
      const job = new RefreshFingerprintJob(db, { recordObservation: vi.fn() }, new ScopeService(db), {
        createBudget: (hostname) => {
          asked.push(hostname);
          return {} as never;
        },
        collect: vi.fn().mockResolvedValue({ status: 'unavailable', data: null, durationMs: 1 }) as never,
      });

      const first = await job.refreshStaleAssets();
      expect(asked).toEqual(['www.shop.example.com']);
      expect(first).toMatchObject({ assetsNotAllowed: 1, assetsUnreachable: 1 });

      await expect(job.refreshStaleAssets()).resolves.toMatchObject({ assetsConsidered: 0 });
      expect(asked).toHaveLength(1);
    });
  });
});
