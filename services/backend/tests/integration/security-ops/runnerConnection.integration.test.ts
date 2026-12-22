import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

import { insertAgentSession } from '../../helpers/agentSessionDb';
import { setupTestDb } from '../../helpers/testDb';
import {
  agentSessions,
  organizations,
  runEvents,
  runners,
  runnerTokens,
  runs,
  scopes,
  users,
} from '@/db/schema';
import { MessageRepository } from '@/domains/agent-brain/adapters/persistence/MessageRepository';
import { SessionEventJournalRepository } from '@/domains/agent-brain/adapters/persistence/SessionEventJournalRepository';
import { SessionRepository } from '@/domains/agent-brain/adapters/persistence/SessionRepository';
import { ToolExecutionAdapter } from '@/domains/agent-brain/adapters/ToolExecutionAdapter';
import { SessionStore } from '@/domains/agent-brain/application/core/SessionStore';
import { SessionJournalRecoveryService } from '@/domains/agent-brain/application/services/SessionJournalRecoveryService';
import { SessionPersistenceService } from '@/domains/agent-brain/infrastructure/persistence/SessionPersistenceService';
import { OrganizationService } from '@/domains/security-ops/organization/OrganizationService';
import { remoteExecAdapter } from '@/domains/security-ops/runners/RemoteExecAdapter';
import { runnerConnectionRegistry } from '@/domains/security-ops/runners/RunnerConnectionRegistry';
import { RunnerService } from '@/domains/security-ops/runners/RunnerService';
import { RunPhaseReplanRepository } from '@/domains/security-ops/runs/RunPhaseReplanRepository';
import { RunService } from '@/domains/security-ops/runs/RunService';
import { SystemRecoveryWorker } from '@/domains/security-ops/runs/SystemRecoveryWorker';
import { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import {
  attachRunnerAgentWebSocketServer,
  type RunnerWebSocketServerHandle,
} from '@/interfaces/http/controllers/runner-agent.websocket';
import { createTestWorkspaceManager } from '@/shared/testing/workspaceManager';

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/db/client', () => ({
  get db() {
    return holder.db;
  },
}));

const maybeDescribe = process.env.TEST_DATABASE_URL ? describe : describe.skip;

const CONNECT = '/api/app/runner-agent/connect';
const CAPABILITIES = 'exec,session_init,session_destroy,file_stat,browser_action';
const CHECK_MS = 15_000;

maybeDescribe('the connection of a private runner', () => {
  let harness: NonNullable<Awaited<ReturnType<typeof setupTestDb>>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let organizationId: string;
  let userId: string;
  let runnerId: string;
  let token: string;
  let runnerService: RunnerService;
  let runService: RunService;
  let journal: SessionEventJournalRepository;
  let sessionStore: SessionStore;
  let server: http.Server;
  let handle: RunnerWebSocketServerHandle;
  let port: number;
  const clients: WebSocket[] = [];

  /** The runner program, as far as signing in goes. */
  const signIn = (options: { token?: string; path?: string; headers?: Record<string, string> } = {}): WebSocket => {
    const client = new WebSocket(`ws://127.0.0.1:${port}${options.path ?? CONNECT}`, {
      headers: {
        authorization: `Bearer ${options.token ?? token}`,
        'x-runner-protocol-version': '2',
        'x-runner-capabilities': CAPABILITIES,
        ...options.headers,
      },
    });
    client.on('error', () => undefined);
    clients.push(client);
    return client;
  };

  const connect = async (options: Parameters<typeof signIn>[0] = {}): Promise<WebSocket> => {
    const client = signIn(options);
    await new Promise<void>((resolve, reject) => {
      client.once('open', resolve);
      client.once('error', reject);
    });
    await vi.waitFor(async () => expect((await readRunner()).status).toBe('online'));
    return client;
  };

  const refusalOf = (client: WebSocket): Promise<{ status?: number; text: string }> =>
    new Promise((resolve) => {
      client.once('unexpected-response', (_request, response) => {
        let text = '';
        response.on('data', (chunk) => { text += String(chunk); });
        response.on('end', () => resolve({ status: response.statusCode, text }));
      });
    });

  const closeCodeOf = (client: WebSocket): Promise<number> =>
    new Promise((resolve) => client.once('close', (code) => resolve(code)));

  const readRunner = async () => (await db.select().from(runners).where(eq(runners.id, runnerId)))[0];
  const readSession = async (id: string) => (await db.select().from(agentSessions).where(eq(agentSessions.id, id)))[0];
  const readRunStatus = async (id: string) => (await db.select().from(runs).where(eq(runs.id, id)))[0].status;
  const nextCheck = () => vi.advanceTimersByTimeAsync(CHECK_MS);

  beforeAll(async () => {
    harness = (await setupTestDb())!;
    db = harness.db;
    holder.db = harness.db;
  });

  afterAll(async () => {
    await harness?.dispose();
  });

  beforeEach(async () => {
    userId = randomUUID();
    const slug = `runner-${randomUUID()}`;
    await db.insert(users).values({ id: userId, email: `${slug}@example.com`, password_hash: 'test' });
    [{ id: organizationId }] = await db
      .insert(organizations)
      .values({ name: 'Runner', slug })
      .returning({ id: organizations.id });

    runnerService = new RunnerService(db);
    runService = new RunService(db, new OrganizationService(db), new ScopeService(db));
    const deployed = await runnerService.deployRunner(organizationId, { name: 'Office network' });
    runnerId = deployed.runner.id;
    token = deployed.token!;

    journal = new SessionEventJournalRepository(db);
    sessionStore = new SessionStore({
      sessionRepository: new SessionPersistenceService({
        sessions: new SessionRepository(db),
        messages: new MessageRepository(db),
      } as never),
      sessionEventJournal: journal,
      workspaceManager: createTestWorkspaceManager(),
    });

    // Only the regular check of the runners is advanced by hand.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    server = http.createServer((_request, response) => response.end('ok'));
    handle = attachRunnerAgentWebSocketServer(server, {
      sessionStore,
      agentServices: {
        ports: {
          events: {
            // What createAppContext does with every change of a session.
            emit: (sessionId: string, event: { type: string; data: { status: string; blocked_reason?: string } }) => {
              if (event.type !== 'session.status') return;
              void runService.onSessionStatusChange(sessionId, event.data.blocked_reason ?? event.data.status);
            },
          },
        },
      },
    } as never);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) client.terminate();
    await handle.close();
    await new Promise((resolve) => server.close(resolve));
    sessionStore.shutdown();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('who gets in', () => {
    it('tells everybody else why not', async () => {
      await expect(refusalOf(signIn({ path: '/elsewhere' }))).resolves.toMatchObject({ status: 404 });
      await expect(refusalOf(signIn({ headers: { authorization: '' } }))).resolves.toMatchObject({ status: 401 });
      await expect(refusalOf(signIn({ token: 'nsr_wrong' }))).resolves.toMatchObject({
        status: 401,
        text: 'Invalid runner token',
      });

      await expect(refusalOf(signIn({ headers: { 'x-runner-protocol-version': '1' } }))).resolves.toMatchObject({
        status: 426,
        text: expect.stringContaining('older than the server'),
      });
      expect((await readRunner()).metadata.healthState).toBe('upgrade_required');
    });

    it('notes the address the reverse proxy saw, not the one the client claims', async () => {
      await connect({ headers: { 'x-forwarded-for': '203.0.113.66, 10.4.0.7' } });

      expect(await readRunner()).toMatchObject({ status: 'online', ipAddress: '10.4.0.7' });
    });

    it('survives a connection that breaks while its token is looked up', async () => {
      let connectionBroke = (): void => undefined;
      const broken = new Promise<void>((resolve) => { connectionBroke = resolve; });
      vi.spyOn(RunnerService.prototype, 'authenticateToken').mockImplementationOnce(async () => {
        await broken;
        throw new Error('Invalid runner token');
      });

      const rude = net.connect(port, '127.0.0.1');
      rude.on('error', () => undefined);
      server.once('upgrade', (_request, socket) => socket.once('close', connectionBroke));
      rude.write(
        `GET ${CONNECT} HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
          'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nAuthorization: Bearer nope\r\n\r\n',
      );
      await new Promise((resolve) => server.once('upgrade', resolve));
      rude.resetAndDestroy();
      await broken;

      // An unhandled socket error would have ended the process, and with it this test run.
      await connect();
      expect(runnerConnectionRegistry.isConnected(runnerId)).toBe(true);
    });
  });

  describe('who has to leave', () => {
    it('is cut off when its token was replaced and the time to change it is over', async () => {
      const client = await connect();
      const closed = closeCodeOf(client);
      const replaced = await runnerService.rotateToken(organizationId, runnerId);

      await nextCheck();
      expect(runnerConnectionRegistry.isConnected(runnerId)).toBe(true);

      await db
        .update(runnerTokens)
        .set({ gracePeriodUntil: new Date(Date.now() - 1) })
        .where(eq(runnerTokens.isActive, false));
      await nextCheck();

      await expect(closed).resolves.toBe(4001);
      await expect(refusalOf(signIn())).resolves.toMatchObject({ status: 401 });
      await vi.waitFor(async () => {
        const runner = await readRunner();
        expect(runner.status).toBe('offline');
        // The page keeps saying what to do.
        expect(runner.metadata.healthState).toBe('awaiting_redeploy');
      });

      await connect({ token: replaced.token });
    });

    it('is cut off at once when the runner is deleted', async () => {
      const client = await connect();
      const closed = closeCodeOf(client);

      await runnerService.deleteRunner(organizationId, runnerId);

      expect(runnerConnectionRegistry.isConnected(runnerId)).toBe(false);
      await expect(closed).resolves.toBe(4001);
      await expect(refusalOf(signIn())).resolves.toMatchObject({ status: 401 });
    });
  });

  it('writes down that a runner is there with the regular check, not with every message', async () => {
    const client = await connect();
    const longAgo = new Date(Date.now() - 600_000);
    await db.update(runners).set({ lastHeartbeatAt: longAgo }).where(eq(runners.id, runnerId));

    for (let index = 0; index < 5; index += 1) client.ping();
    await new Promise<void>((resolve) => client.once('pong', () => resolve()));
    expect((await readRunner()).lastHeartbeatAt).toEqual(longAgo);

    await nextCheck();
    await vi.waitFor(async () => {
      expect((await readRunner()).lastHeartbeatAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
    });
  });

  it('reports a runner that stays away once, and again only after it was back', async () => {
    const client = await connect();
    const lastHeardFrom = (minutesAgo: number) => db
      .update(runners)
      .set({ lastHeartbeatAt: new Date(Date.now() - minutesAgo * 60_000) })
      .where(eq(runners.id, runnerId));
    const reported = async () =>
      (await runnerService.findNewlyAbsentRunners()).filter((runner) => runner.id === runnerId);

    await lastHeardFrom(2);
    await expect(reported()).resolves.toEqual([]); // still connected

    client.terminate();
    await vi.waitFor(async () => expect((await readRunner()).status).toBe('offline'));
    await lastHeardFrom(0);
    await expect(reported()).resolves.toEqual([]); // away for a moment only
    await lastHeardFrom(2);
    await expect(reported()).resolves.toMatchObject([{ id: runnerId, name: 'Office network' }]);
    await expect(reported()).resolves.toEqual([]);

    const back = await connect();
    back.terminate();
    await vi.waitFor(async () => expect((await readRunner()).status).toBe('offline'));
    await lastHeardFrom(3 * 24 * 60);
    await expect(reported()).resolves.toEqual([]); // given up long ago
    await lastHeardFrom(2);
    await expect(reported()).resolves.toHaveLength(1);
  });

  describe('with the runner program itself', () => {
    let program: ChildProcess;
    let workspaces: string;
    const work = () => ({ runnerId, sessionId: 'session-1', workspaceKey: 'run-1' });

    beforeEach(async () => {
      workspaces = await mkdtemp(path.join(os.tmpdir(), 'runner-'));
      program = spawn(process.execPath, [path.resolve(__dirname, '../../../../shell-server/src/index.js')], {
        env: {
          PATH: process.env.PATH,
          TOKEN: token,
          API_URL: `http://127.0.0.1:${port}`,
          WORKSPACE_ROOT: workspaces,
          RECONNECT_INITIAL_DELAY_MS: '20',
        },
        stdio: 'ignore',
      });
      await vi.waitFor(async () => expect((await readRunner()).status).toBe('online'), { timeout: 10_000 });
    });

    afterEach(async () => {
      program.kill('SIGKILL');
      await rm(workspaces, { recursive: true, force: true });
    });

    it('runs commands and hands over files', async () => {
      const chunks: string[] = [];
      await expect(remoteExecAdapter.exec({
        ...work(),
        cmd: 'echo found; echo hidden >&2; echo "<xml/>" > scan.xml; exit 4',
        onStdout: (chunk) => chunks.push(chunk),
      })).resolves.toMatchObject({ exitCode: 4, stdout: 'found\n', stderr: 'hidden\n', timedOut: false });
      expect(chunks.join('')).toBe('found\n');

      await expect(remoteExecAdapter.readFile({ ...work(), path: 'scan.xml' })).resolves.toEqual(Buffer.from('<xml/>\n'));
      await remoteExecAdapter.writeFile({ ...work(), path: 'notes/todo.md', content: 'Check the printer' });
      await expect(remoteExecAdapter.statFile({ ...work(), path: 'notes/todo.md' })).resolves.toMatchObject({ exists: true, isFile: true });
      const artifacts = await remoteExecAdapter.fetchArtifacts({ ...work(), paths: ['notes', 'scan.xml'] });
      expect([...artifacts.keys()]).toEqual(['notes/todo.md', 'scan.xml']);
      expect((await readRunner()).version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('keeps the output of a command that takes too long', async () => {
      await expect(remoteExecAdapter.exec({ ...work(), cmd: 'echo half; sleep 60', timeoutMs: 1_000 }))
        .resolves.toMatchObject({ stdout: 'half\n', timedOut: true });
    });

    it('ends a command that was stopped', async () => {
      const controller = new AbortController();
      const command = remoteExecAdapter.exec({
        ...work(),
        cmd: 'echo running; (sleep 3; touch survived) & wait',
        signal: controller.signal,
        onStdout: () => controller.abort('aborted_by_user'),
      });
      await expect(command).rejects.toThrow('aborted_by_user');

      await new Promise((resolve) => setTimeout(resolve, 3_500));
      await expect(remoteExecAdapter.statFile({ ...work(), path: 'survived' })).resolves.toMatchObject({ exists: false });
    });

    it('signs in again after the server restarted', async () => {
      const before = (await readRunner()).lastHeartbeatAt.getTime();
      runnerConnectionRegistry.closeAll();

      await vi.waitFor(async () => expect((await readRunner()).lastHeartbeatAt.getTime()).toBeGreaterThan(before), { timeout: 10_000 });
      await expect(remoteExecAdapter.exec({ ...work(), cmd: 'echo back' })).resolves.toMatchObject({ stdout: 'back\n' });
    });
  });

  describe('an assessment on a runner that loses its connection', () => {
    let runId: string;
    let sessionId: string;
    const processClaimedMessage = vi.fn(async () => undefined);

    const createWorker = () => new SystemRecoveryWorker({
      db,
      sessions: new SessionRepository(db),
      replans: new RunPhaseReplanRepository(db),
      runService,
      startRunService: { dispatchClaimedPhaseReplan: vi.fn() } as never,
      leases: {} as never,
      config: { queueCloudRuns: false } as never,
      agentServices: { sessionStore, orchestrator: { processClaimedMessage } } as never,
      journalRecovery: new SessionJournalRecoveryService(journal, new ToolExecutionAdapter(db)),
      runnerConnections: runnerConnectionRegistry,
    });

    const makeDue = () => db
      .update(agentSessions)
      .set({ nextAttemptAt: new Date(Date.now() - 1_000) })
      .where(eq(agentSessions.id, sessionId));
    const countRunEvents = async () => (await db.select().from(runEvents).where(eq(runEvents.runId, runId))).length;

    /** An agent in the middle of a turn, as ProcessMessageCommand leaves it. */
    const startTurn = async (): Promise<AbortController> => {
      const controller = new AbortController();
      await sessionStore.getOrHydrate(sessionId);
      await sessionStore.startTurnAsync(sessionId, controller);
      await sessionStore.beginJournalTurnAsync(sessionId, 1, {
        id: randomUUID(),
        role: 'user',
        content: 'Look at the office network',
        timestamp: Date.now(),
      } as never);
      return controller;
    };

    beforeEach(async () => {
      processClaimedMessage.mockClear();
      const [scope] = await db
        .insert(scopes)
        .values({ organizationId, userId, name: 'Office' })
        .returning({ id: scopes.id });
      [{ id: runId }] = await db
        .insert(runs)
        .values({
          organizationId,
          scopeId: scope.id,
          userId,
          goal: 'Look at the office network',
          status: 'running',
          executionTarget: 'scope_runner',
          runnerId,
        })
        .returning({ id: runs.id });
      sessionId = await insertAgentSession(db, {
        userId,
        mode: 'automated',
        metadata: {
          flags: { securityops: { runId, runnerId, runnerName: 'Office network', executionTarget: 'scope_runner' } },
        },
      });
      await db.update(runs).set({ sessionId }).where(eq(runs.id, runId));
    });

    it('waits for the runner and goes on when it is back', async () => {
      const worker = createWorker();
      const client = await connect();
      const controller = await startTurn();

      client.terminate();
      await vi.waitFor(() => expect(controller.signal.aborted).toBe(true));
      expect(controller.signal.reason).toBe('runner_unavailable');
      await sessionStore.finishJournalTurnAsync(sessionId, 1, 'interrupted', 'abort');
      await sessionStore.clearCurrentTurnAsync(sessionId);

      await vi.waitFor(async () => expect(await readRunStatus(runId)).toBe('runner_unavailable'));
      const waiting = await readSession(sessionId);
      expect(waiting.blockedReason).toBe('runner_unavailable');
      expect(waiting.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

      // Still away: it looks again later and leaves everything as it is.
      const eventsBefore = await countRunEvents();
      const journalBefore = (await journal.load(sessionId)).length;
      await makeDue();
      await worker.tick();
      expect(processClaimedMessage).not.toHaveBeenCalled();
      const stillWaiting = await readSession(sessionId);
      expect(stillWaiting).toMatchObject({ blockedReason: 'runner_unavailable', executionClaimToken: null });
      expect(stillWaiting.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
      expect(await readRunStatus(runId)).toBe('runner_unavailable');
      expect(await countRunEvents()).toBe(eventsBefore);
      expect(await journal.load(sessionId)).toHaveLength(journalBefore);

      // Back again.
      await connect();
      await makeDue();
      await worker.tick();
      expect(processClaimedMessage).toHaveBeenCalledExactlyOnceWith(sessionId, expect.any(String));
      expect((await readSession(sessionId)).blockedReason).toBeNull();
      expect(sessionStore.get(sessionId)?.blockedReason).toBeUndefined();
      expect(await readRunStatus(runId)).toBe('running');
    });

    it('stays stopped when somebody stopped it meanwhile', async () => {
      const worker = createWorker();
      const client = await connect();
      await startTurn();
      client.terminate();
      await vi.waitFor(async () => expect((await readSession(sessionId)).blockedReason).toBe('runner_unavailable'));
      await sessionStore.finishJournalTurnAsync(sessionId, 1, 'interrupted', 'abort');
      await sessionStore.clearCurrentTurnAsync(sessionId);

      await sessionStore.recordStopRequestedAsync(sessionId, 'Stopped by operator.', userId);
      await connect();
      await makeDue();
      await worker.tick();

      expect(processClaimedMessage).not.toHaveBeenCalled();
      expect((await readSession(sessionId)).nextAttemptAt).toBeNull();
    });

    it('does not take a restart of the server for an outage', async () => {
      await connect();
      const controller = await startTurn();

      await handle.close();

      expect(controller.signal.aborted).toBe(false);
      expect((await readSession(sessionId)).blockedReason).toBeNull();
      expect((await readRunner()).status).toBe('online');
    });
  });
});
