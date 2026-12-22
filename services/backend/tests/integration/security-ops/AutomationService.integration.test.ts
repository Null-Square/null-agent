import { randomUUID } from 'crypto';

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, ne, notInArray } from 'drizzle-orm';

import { setupTestDb } from '../../helpers/testDb';
import { AutomationService } from '@/domains/security-ops/automations/AutomationService';
import { AppError, ERROR_CODES } from '@/shared/errors';
import {
  automationRuns,
  automations,
  assets,
  findings,
  organizations,
  runs,
  users,
} from '@/db/schema';

const maybeDescribe = process.env.TEST_DATABASE_URL ? describe : describe.skip;

maybeDescribe('AutomationService (integration)', () => {
  let harness: Awaited<ReturnType<typeof setupTestDb>> | undefined;
  let skip = false;

  beforeAll(async () => {
    try {
      harness = await setupTestDb();
      if (!harness) {
        skip = true;
      }
    } catch {
      skip = true;
    }
  });

  afterAll(async () => {
    await harness?.dispose();
  });

  const itMaybe = (name: string, fn: () => Promise<void>) =>
    it(name, async () => {
      if (skip || !harness) return;
      await fn();
    });

  const createFixture = async () => {
    const db = harness!.db as any;
    const service = new AutomationService({ db });

    const userId = randomUUID();
    const orgSlug = `automation-confidence-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    await db.insert(users).values({
      id: userId,
      email: `${orgSlug}@example.com`,
      password_hash: 'test',
    });

    const [{ id: orgId }] = await db
      .insert(organizations)
      .values({
        name: 'Automation Confidence Org',
        slug: orgSlug,
      })
      .returning({ id: organizations.id });

    const scopeColumnsResult = await harness!.pool.query<{ column_name: string }>(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'scopes'
    `);
    const scopeColumns = new Set(scopeColumnsResult.rows.map((row) => row.column_name));

    const insertScope = async (name: string): Promise<string> => {
      const insertColumns = ['organization_id', 'name'];
      const insertValues: Array<string | boolean> = [orgId, name];

      if (scopeColumns.has('user_id')) {
        insertColumns.push('user_id');
        insertValues.push(userId);
      }
      if (scopeColumns.has('kind')) {
        insertColumns.push('kind');
        insertValues.push('domain');
      }
      if (scopeColumns.has('safe_mode')) {
        insertColumns.push('safe_mode');
        insertValues.push(true);
      }
      if (scopeColumns.has('status')) {
        insertColumns.push('status');
        insertValues.push('active');
      }

      const placeholders = insertColumns.map((_, index) => `$${index + 1}`).join(', ');
      const scopeInsert = await harness!.pool.query<{ id: string }>(
        `INSERT INTO scopes (${insertColumns.join(', ')}) VALUES (${placeholders}) RETURNING id`,
        insertValues,
      );
      const scopeId = scopeInsert.rows[0]?.id;
      if (!scopeId) {
        throw new Error('Failed to create scope fixture');
      }
      return scopeId;
    };

    const scopeId = await insertScope('Primary');
    const secondaryScopeId = await insertScope('Secondary');

    const goal = `Automation goal ${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const [{ id: assetId }] = await db
      .insert(assets)
      .values({
        organizationId: orgId,
        scopeId,
        userId,
        kind: 'domain',
        value: 'example.com',
      })
      .returning({ id: assets.id });

    const createFinding = async (confidenceScore: number) => {
      const [row] = await db
        .insert(findings)
        .values({
          organizationId: orgId,
          scopeId,
          userId,
          assetId,
          title: `Finding ${confidenceScore}`,
          severity: 'medium',
          state: 'potential',
          summary: 'Test finding',
          confidenceScore,
          dedupeKey: randomUUID(),
        })
        .returning({ id: findings.id });
      return row.id;
    };

    return {
      db,
      service,
      userId,
      orgId,
      scopeId,
      secondaryScopeId,
      goal,
      createFinding,
    };
  };

  itMaybe('triggers event automations only when finding confidence is below threshold', async () => {
    const fixture = await createFixture();
    const { service, orgId, scopeId, goal, userId, createFinding } = fixture;

    await service.createAutomation(orgId, userId, {
      name: 'Retest low-confidence findings',
      scopeId,
      goal,
      triggerType: 'event',
      triggerConfig: {
        eventType: 'finding_created',
        filter: { confidence_below: 0.6 },
      },
      isActive: true,
    });

    const lowConfidenceFindingId = await createFinding(0.45);
    const highConfidenceFindingId = await createFinding(0.91);

    const low = await service.evaluateEvent(orgId, {
      type: 'finding_created',
      payload: { findingId: lowConfidenceFindingId },
    });
    expect(low.triggered).toBe(1);

    const high = await service.evaluateEvent(orgId, {
      type: 'finding_created',
      payload: { findingId: highConfidenceFindingId },
    });
    expect(high.triggered).toBe(0);
  });

  itMaybe('answers only to assessments in its own scope that match its filter, and keeps that scope', async () => {
    const { db, service, orgId, scopeId, secondaryScopeId, goal, userId } = await createFixture();
    const { id } = await service.createAutomation(orgId, userId, {
      name: 'Chain after discovery',
      scopeId,
      goal,
      triggerType: 'event',
      triggerConfig: {
        eventType: 'run_completed',
        filter: { goal_contains: 'attack surface discovery' },
      },
    });
    const finish = (payload: Record<string, unknown>) =>
      service.evaluateEvent(orgId, {
        type: 'run_completed',
        payload: { runId: randomUUID(), scopeId, goal: 'Attack surface discovery', ...payload },
      });

    await expect(finish({ goal: 'Vulnerability assessment follow-up' })).resolves.toEqual({ triggered: 0 });
    await expect(finish({ scopeId: secondaryScopeId })).resolves.toEqual({ triggered: 0 });
    await expect(finish({})).resolves.toEqual({ triggered: 1 });

    const [row] = await db.select().from(automations).where(eq(automations.id, id));
    expect(row.scopeId).toBe(scopeId);
    expect(row.nextRunAt).toBeInstanceOf(Date);
  });

  itMaybe('never sets off itself or an endless chain', async () => {
    const { db, service, orgId, scopeId, goal, userId } = await createFixture();
    const { id } = await service.createAutomation(orgId, userId, {
      name: 'After every assessment',
      scopeId,
      goal,
      triggerType: 'event',
      triggerConfig: { eventType: 'run_completed' },
    });
    const finish = async (trigger: 'manual' | 'event', startedByAutomation = false) => {
      const [run] = await db
        .insert(runs)
        .values({ organizationId: orgId, scopeId, userId, goal, status: 'completed', trigger })
        .returning({ id: runs.id });
      if (startedByAutomation) await db.insert(automationRuns).values({ automationId: id, runId: run.id });
      return service.evaluateEvent(orgId, { type: 'run_completed', payload: { runId: run.id, scopeId, goal } });
    };

    await expect(finish('event')).resolves.toEqual({ triggered: 0 });
    await expect(finish('manual', true)).resolves.toEqual({ triggered: 0 });
    await expect(finish('manual')).resolves.toEqual({ triggered: 1 });
  });

  itMaybe('says why an assessment did not start, once, and waits for its next turn', async () => {
    const { db, orgId, scopeId, goal, userId } = await createFixture();
    const notify = vi.fn().mockResolvedValue(null);
    const runExecutor = vi.fn();
    const service = new AutomationService({ db, runExecutor, notify });
    const { id } = await service.createAutomation(orgId, userId, {
      name: 'Hourly check',
      scopeId,
      goal,
      triggerType: 'continuous',
      triggerConfig: { intervalMinutes: 60 },
    });
    // The evaluation takes every automation that is due; only this test's is of interest here.
    await db.update(automations).set({ isActive: false }).where(ne(automations.id, id));
    const evaluateWhenDue = async (outcome: unknown) => {
      await db.update(automations).set({ nextRunAt: new Date(Date.now() - 1_000) }).where(eq(automations.id, id));
      runExecutor.mockImplementationOnce(async () => {
        if (outcome instanceof Error) throw outcome;
        return outcome;
      });
      await service.evaluateDueAutomations();
      const [row] = await db.select().from(automations).where(eq(automations.id, id));
      return row;
    };
    const minutesUntil = (date: Date) => (date.getTime() - Date.now()) / 60_000;
    const needsPerson = () => new AppError(ERROR_CODES.SCOPE_TARGET_UNVERIFIED, 'Verify a target first.');

    const blocked = await evaluateWhenDue(needsPerson());
    expect(blocked).toMatchObject({ isActive: true, deferredReason: 'Verify a target first.' });
    expect(minutesUntil(blocked.nextRunAt)).toBeGreaterThan(55);
    await evaluateWhenDue(needsPerson());
    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      userId,
      title: 'Hourly check did not start',
      message: 'Verify a target first.',
      link: `/automations/${id}`,
    }));

    const broken = await evaluateWhenDue(new Error('connect ECONNREFUSED 10.0.0.5:5432'));
    expect(broken.deferredReason).not.toContain('10.0.0.5');
    expect(minutesUntil(broken.nextRunAt)).toBeLessThanOrEqual(10);

    const [run] = await db
      .insert(runs)
      .values({ organizationId: orgId, scopeId, userId, goal })
      .returning();
    const recovered = await evaluateWhenDue({ run, sessionId: null });
    expect(recovered).toMatchObject({ deferredReason: null, deferredAt: null });
  });

  itMaybe('waits for its own unfinished assessment instead of starting another', async () => {
    const { db, orgId, scopeId, goal, userId } = await createFixture();
    const startRun = async () => {
      const [run] = await db
        .insert(runs)
        .values({ organizationId: orgId, scopeId, userId, goal, status: 'running' })
        .returning();
      return { run, sessionId: null };
    };
    const runExecutor = vi.fn(startRun);
    const notify = vi.fn();
    const service = new AutomationService({ db, runExecutor, notify });
    const create = (name: string, trigger: Pick<Parameters<typeof service.createAutomation>[2], 'triggerType' | 'triggerConfig'>) =>
      service.createAutomation(orgId, userId, { name, scopeId, goal, ...trigger });
    const interval = await create('Interval', { triggerType: 'continuous', triggerConfig: { intervalMinutes: 60 } });
    const yearly = await create('Yearly', { triggerType: 'scheduled', triggerConfig: { cron: '0 0 1 1 *', timezone: 'UTC' } });
    await db.update(automations).set({ isActive: false }).where(notInArray(automations.id, [interval.id, yearly.id]));
    const evaluateWhenDue = async () => {
      await db.update(automations).set({ nextRunAt: new Date(Date.now() - 1_000) }).where(eq(automations.isActive, true));
      return service.evaluateDueAutomations();
    };

    await expect(evaluateWhenDue()).resolves.toEqual({ triggered: 2, errors: [] });
    await expect(evaluateWhenDue()).resolves.toEqual({ triggered: 0, errors: [] });
    expect(runExecutor).toHaveBeenCalledTimes(2);
    expect(notify).not.toHaveBeenCalled();
    const nextStart = async (id: string) => {
      const waiting = await service.getAutomation(orgId, id);
      expect(waiting.deferredReason).toBe('The assessment it started before is not finished yet.');
      return waiting.nextRunAt!;
    };
    expect((await nextStart(interval.id)).getTime()).toBeLessThanOrEqual(Date.now() + 10 * 60_000);
    expect((await nextStart(yearly.id)).toISOString()).toMatch(/-01-01T00:00:00\.000Z$/);

    await db.update(runs).set({ status: 'completed' }).where(eq(runs.scopeId, scopeId));
    await expect(evaluateWhenDue()).resolves.toEqual({ triggered: 2, errors: [] });
    await expect(service.getAutomation(orgId, interval.id)).resolves.toMatchObject({ deferredReason: null });
  });

  itMaybe('starts one assessment for two clicks on Run now', async () => {
    const { db, orgId, scopeId, goal, userId } = await createFixture();
    const [run] = await db
      .insert(runs)
      .values({ organizationId: orgId, scopeId, userId, goal })
      .returning();
    const runExecutor = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { run, sessionId: null };
    });
    const service = new AutomationService({ db, runExecutor });
    const { id } = await service.createAutomation(orgId, userId, {
      name: 'On demand',
      scopeId,
      goal,
      triggerType: 'continuous',
      triggerConfig: { intervalMinutes: 60 },
    });

    const [first, second] = await Promise.all([service.triggerNow(orgId, id), service.triggerNow(orgId, id)]);

    expect(runExecutor).toHaveBeenCalledOnce();
    expect(second.run.id).toBe(first.run.id);
    await expect(service.getAutomation(orgId, id)).resolves.toMatchObject({ runs: [{ runId: run.id }] });
  });
});
