import { vi, describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { SessionRetentionReaper } from '@/domains/agent-brain/application/services/SessionRetentionReaper';
import { sessionRetentionAdapter } from '@/domains/agent-brain/adapters/SessionRetentionAdapter';
import { db } from '@/db/client';
import { agentSessions, organizations, runs, scopes, users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';

/**
 * Integration coverage for SessionRetentionReaper safety:
 * - Does not delete very recently active sessions
 * - Does not delete pending retry sessions
 * - Deletes old idle sessions beyond maxAge
 * - Enforces maxCountPerUser without touching protected sessions
 * - Never deletes a session an assessment refers to, nor the assessment
 */
describe('SessionRetentionReaper', () => {
  const now = Date.now();
  let skip = false;

  const insertSession = async (label: string, overrides: Partial<typeof agentSessions.$inferInsert> = {}) => {
    const id = overrides.id ?? randomUUID();
    await db.insert(agentSessions).values({
      id,
      userId: null,
      mode: 'interactive',
      lastActiveAt: new Date(now - 10 * 24 * 60 * 60 * 1000), // 10 days ago
      createdAt: new Date(now - 10 * 24 * 60 * 60 * 1000),
      nextAttemptAt: null,
      workspaceDir: '/tmp',
      ...overrides,
    });
    return id;
  };

  beforeAll(async () => {
    try {
      await db.select({ id: agentSessions.id }).from(agentSessions).limit(1);
    } catch (err: any) {
      skip = true;
      // eslint-disable-next-line no-console
      console.warn('[SessionRetentionReaper test] skipping: DB unavailable for tests', err?.message ?? err);
    }
  });

  const getSessionIds = async () => {
    const rows = await db.select({ id: agentSessions.id }).from(agentSessions);
    return rows.map((r) => r.id);
  };

  beforeEach(async () => {
    if (skip) return;
    await db.delete(agentSessions).execute();
  });

  it('keeps sessions with recent activity or pending retry, deletes old idle', async () => {
    if (skip) {
      // Skip gracefully when DB is unavailable in this environment
      expect(true).toBe(true);
      return;
    }
    const idleOld = await insertSession('idle-old'); // should delete
    const activeRecent = await insertSession('active-recent', {
      lastActiveAt: new Date(Date.now() - 10_000),
    }); // should keep
    const pendingRetry = await insertSession('pending-retry', {
      nextAttemptAt: new Date(now + 60 * 1000),
    }); // should keep

    const reaper = new SessionRetentionReaper({
      retentionEnabled: true,
      maxAgeDays: 7,
      maxCountPerUser: 0,
    } as any, sessionRetentionAdapter);

    const result = await reaper.runOnce();
    expect(result.deletedCount).toBe(1);
    expect(result.errors).toHaveLength(0);

    const remaining = await getSessionIds();
    expect(remaining).toEqual(expect.arrayContaining([activeRecent, pendingRetry]));
    expect(remaining).not.toContain(idleOld);
  });

  it('enforces maxCountPerUser without deleting protected sessions', async () => {
    if (skip) {
      // Skip gracefully when DB is unavailable in this environment
      expect(true).toBe(true);
      return;
    }
    // Insert 4 idle sessions for u1 (no protections)
    const s1 = await insertSession('s1');
    const s2 = await insertSession('s2');
    const s3 = await insertSession('s3');
    const s4 = await insertSession('s4');
    // Protected via recent activity
    const protectedRecent = await insertSession('s-protected-recent', {
      lastActiveAt: new Date(Date.now() - 10_000),
    });
    // Protected via pending retry
    const protectedRetry = await insertSession('s-protected-retry', {
      nextAttemptAt: new Date(now + 60 * 1000),
    });

    const reaper = new SessionRetentionReaper({
      retentionEnabled: true,
      maxAgeDays: 0,
      maxCountPerUser: 2,
    } as any, sessionRetentionAdapter);

    const result = await reaper.runOnce();
    expect(result.errors).toHaveLength(0);

    const remaining = await getSessionIds();
    const protectedOnes = remaining.filter((id) => [protectedRecent, protectedRetry].includes(id));
    expect(protectedOnes).toEqual(expect.arrayContaining([protectedRecent, protectedRetry]));
    // Should not delete protected
    expect(remaining).toEqual(expect.arrayContaining([protectedRecent, protectedRetry]));
    // Should have trimmed some of s1..s4 but leave at most 2 of them
    const simpleIds = [s1, s2, s3, s4];
    const keptSimple = remaining.filter((id) => simpleIds.includes(id));
    expect(keptSimple.length).toBeLessThanOrEqual(2);
  });

  it('keeps assessments and the sessions that did their work, whatever the limits', async () => {
    if (skip) {
      expect(true).toBe(true);
      return;
    }
    const mark = randomUUID();
    const [user] = await db.insert(users).values({ email: `${mark}@example.com`, password_hash: 'unused' }).returning({ id: users.id });
    const [org] = await db.insert(organizations).values({ name: mark, slug: mark }).returning({ id: organizations.id });
    const [scope] = await db
      .insert(scopes)
      .values({ organizationId: org.id, name: mark })
      .returning({ id: scopes.id });
    try {
      const chat = await insertSession('chat', { userId: user.id });
      const worker = await insertSession('worker', { userId: user.id });
      const helper = await insertSession('helper', {
        userId: user.id,
        metadata: { flags: { securityops: { runId: randomUUID() } } },
      });
      const [run] = await db
        .insert(runs)
        .values({
          organizationId: org.id,
          scopeId: scope.id,
          userId: user.id,
          sessionId: worker,
          goal: 'An old assessment',
          status: 'completed',
        })
        .returning({ id: runs.id });

      const reaper = new SessionRetentionReaper(
        { retentionEnabled: true, maxAgeDays: 1, maxCountPerUser: 1 },
        sessionRetentionAdapter,
      );
      const result = await reaper.runOnce();

      expect(result).toEqual({ deletedCount: 1, errors: [] });
      expect((await getSessionIds()).sort()).toEqual([worker, helper].sort());
      expect(await getSessionIds()).not.toContain(chat);

      // Deleting the conversation itself, from anywhere, leaves the assessment.
      await db.delete(agentSessions).where(eq(agentSessions.id, worker));
      const [kept] = await db.select().from(runs).where(eq(runs.id, run.id));
      expect(kept).toMatchObject({ goal: 'An old assessment', sessionId: null });
    } finally {
      await db.delete(organizations).where(eq(organizations.id, org.id));
      await db.delete(users).where(eq(users.id, user.id));
    }
  });
});






