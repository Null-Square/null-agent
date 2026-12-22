import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { organizations, runners, runs, scopes, users } from '@/db/schema';
import { OrganizationService } from '@/domains/security-ops/organization/OrganizationService';
import { RunService } from '@/domains/security-ops/runs/RunService';
import { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import { setupTestDb } from '../../helpers/testDb';

const maybeDescribe = process.env.TEST_DATABASE_URL ? describe : describe.skip;

maybeDescribe('the list of assessments (integration)', () => {
  let harness: NonNullable<Awaited<ReturnType<typeof setupTestDb>>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let organizationId: string;
  let userId: string;
  let shopId: string;
  let blogId: string;
  let service: RunService;

  const insertRun = async (title: string, minutesAgo: number, values: Record<string, unknown> = {}) => {
    await db.insert(runs).values({
      organizationId,
      scopeId: shopId,
      userId,
      title,
      goal: 'Assess the shop',
      status: 'completed',
      plan: `The plan of ${title}`,
      missionEnvelope: { phases: ['recon'] },
      launchPayload: { goal: 'Assess the shop' },
      createdAt: new Date(Date.now() - minutesAgo * 60_000),
      ...values,
    });
  };
  const titles = async (filters: Partial<Parameters<RunService['list']>[1]> = {}) =>
    (await service.list(organizationId, { limit: 50, ...filters })).map((run) => run.title);

  beforeAll(async () => {
    harness = (await setupTestDb())!;
    db = harness.db;
    service = new RunService(db, new OrganizationService(db), new ScopeService(db));

    userId = randomUUID();
    const slug = `run-list-${randomUUID()}`;
    await db.insert(users).values({ id: userId, email: `${slug}@example.com`, password_hash: 'test' });
    [{ id: organizationId }] = await db
      .insert(organizations)
      .values({ name: 'Run list', slug })
      .returning({ id: organizations.id });
    [{ id: shopId }, { id: blogId }] = await db
      .insert(scopes)
      .values([
        { organizationId, userId, name: 'Shop' },
        { organizationId, userId, name: 'Blog' },
      ])
      .returning({ id: scopes.id });
    const [runner] = await db
      .insert(runners)
      .values({ organizationId, name: 'Office network', type: 'private' })
      .returning({ id: runners.id });

    await insertRun('Oldest', 40);
    await insertRun('Needs an answer', 30, { status: 'awaiting_approval' });
    await insertRun('On the blog', 20, { scopeId: blogId, trigger: 'scheduled' });
    await insertRun('Inside', 10, { status: 'running', executionTarget: 'scope_runner', runnerId: runner.id });
  });

  afterAll(async () => {
    await harness?.dispose();
  });

  it('lists the newest first, with the names of scope and runner', async () => {
    const list = await service.list(organizationId, { limit: 50 });

    expect(list.map((run) => [run.title, run.scopeName, run.runnerName])).toEqual([
      ['Inside', 'Shop', 'Office network'],
      ['On the blog', 'Blog', null],
      ['Needs an answer', 'Shop', null],
      ['Oldest', 'Shop', null],
    ]);
  });

  it('leaves the long texts to the page of each assessment', async () => {
    const list = await service.list(organizationId, { limit: 50 });

    for (const run of list) {
      expect(run).not.toHaveProperty('missionEnvelope');
      expect(run).not.toHaveProperty('launchPayload');
    }
    // Whether a plan waits for approval is decided by the plan itself.
    expect(list.map((run) => run.plan)).toEqual([null, null, 'The plan of Needs an answer', null]);
  });

  it('narrows by scope, status and trigger, and keeps the newest when it is cut', async () => {
    await expect(titles({ scopeId: blogId })).resolves.toEqual(['On the blog']);
    await expect(titles({ statuses: ['user_paused', 'awaiting_approval'] })).resolves.toEqual(['Needs an answer']);
    await expect(titles({ statuses: ['completed'], trigger: 'manual' })).resolves.toEqual(['Oldest']);
    await expect(titles({ trigger: 'scheduled' })).resolves.toEqual(['On the blog']);
    await expect(titles({ limit: 2 })).resolves.toEqual(['Inside', 'On the blog']);
  });

  it('never shows the assessments of another organization', async () => {
    await expect(service.list(randomUUID(), { limit: 50 })).resolves.toEqual([]);
  });
});
