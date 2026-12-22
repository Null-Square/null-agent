import type { IncomingMessage, Server } from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { AppContext } from '@/app/createAppContext';
import { db } from '@/db/client';
import { AuditService } from '@/domains/security-ops/audit/AuditService';
import { pauseWorkOfRunner } from '@/domains/security-ops/runners/pauseWorkOfRunner';
import { runnerConnectionRegistry } from '@/domains/security-ops/runners/RunnerConnectionRegistry';
import { PRESENCE_CHECK_MS, RunnerPresenceService } from '@/domains/security-ops/runners/RunnerPresenceService';
import { RunnerService, type RunnerAuthContext } from '@/domains/security-ops/runners/RunnerService';
import { logger } from '@/shared/logger';

const RUNNER_CONNECT_PATH = '/api/app/runner-agent/connect';

export type RunnerWebSocketServerHandle = {
  close: () => Promise<void>;
};

const pathOf = (req: IncomingMessage): string => (req.url ?? '/').split('?')[0];

const headerOf = (req: IncomingMessage, name: string): string => req.headers[name]?.toString().trim() ?? '';

const listOf = (req: IncomingMessage, name: string): string[] =>
  headerOf(req, name).split(',').map((entry) => entry.trim()).filter(Boolean);

const bearerTokenOf = (req: IncomingMessage): string | null =>
  /^bearer\s+(\S+)$/i.exec(headerOf(req, 'authorization'))?.[1] ?? null;

/** The address the reverse proxy saw. Only the last entry is the proxy's own; a client can write the others. */
const addressOf = (req: IncomingMessage): string | null =>
  listOf(req, 'x-forwarded-for').at(-1) ?? req.socket.remoteAddress ?? null;

const refuse = (socket: Duplex, status: string, message: string): void => {
  socket.once('finish', () => socket.destroy());
  socket.end(
    `HTTP/1.1 ${status}\r\n` +
      'Content-Type: text/plain; charset=utf-8\r\n' +
      'Connection: close\r\n' +
      `Content-Length: ${Buffer.byteLength(message, 'utf-8')}\r\n` +
      '\r\n' +
      message,
  );
};

/** The address private runners connect to. It is the only WebSocket this server offers. */
export const attachRunnerAgentWebSocketServer = (
  server: Server,
  appContext: Pick<AppContext, 'agentServices' | 'sessionStore'>,
): RunnerWebSocketServerHandle => {
  const log = logger.child({ scope: 'RunnerAgentWebSocket' });
  const runnerService = new RunnerService(db);
  const presence = new RunnerPresenceService({
    runners: runnerService,
    connections: runnerConnectionRegistry,
    audit: new AuditService(db),
    pauseWork: (runnerId) => pauseWorkOfRunner({
      sessionStore: appContext.sessionStore,
      events: appContext.agentServices.ports.events,
      traceRecorder: appContext.agentServices.traceRecorder,
    }, runnerId),
  });
  const wss = new WebSocketServer({ noServer: true, clientTracking: false });

  const findUpgradeNeeded = async (req: IncomingMessage, auth: RunnerAuthContext): Promise<string | null> => {
    const protocolVersion = Number(headerOf(req, 'x-runner-protocol-version')) || 0;
    const capabilities = listOf(req, 'x-runner-capabilities');
    const required = runnerService.getRequiredRunnerCapabilities();
    if (
      protocolVersion >= runnerService.getRequiredRunnerProtocolVersion() &&
      required.every((capability) => capabilities.includes(capability))
    ) {
      return null;
    }
    const message = `This runner is older than the server. Start it again with the current image. Expected protocol ${runnerService.getRequiredRunnerProtocolVersion()} and capabilities ${required.join(', ')}.`;
    await runnerService
      .markConnectionRejected(auth, { reason: 'upgrade_required', message, protocolVersion, capabilities })
      .catch((err: unknown) => {
        log.warn({ err, runnerId: auth.runnerId }, '[runner-agent] Could not note that a runner is too old');
      });
    return message;
  };

  const welcome = (ws: WebSocket, wire: Duplex, req: IncomingMessage, auth: RunnerAuthContext): void => {
    const { runnerId } = auth;
    const userAgent = headerOf(req, 'user-agent');
    const platform = headerOf(req, 'x-runner-platform');
    const networkAddresses = headerOf(req, 'x-runner-network-addresses');

    // Any byte is a sign of life, also those of a large file that is still on its way.
    wire.on('data', () => runnerConnectionRegistry.signOfLife(runnerId, ws));
    ws.on('message', (payload) => runnerConnectionRegistry.handleIncomingMessage(runnerId, ws, payload));
    ws.on('close', () => runnerConnectionRegistry.unregister(runnerId, ws));
    ws.on('error', (err) => log.warn({ err, runnerId }, '[runner-agent] The connection of a runner failed'));

    void presence.arrive(auth, ws, {
      version: headerOf(req, 'x-runner-version') || userAgent || 'shell-server',
      ipAddress: addressOf(req),
      metadata: {
        transport: 'websocket',
        runnerProtocolVersion: headerOf(req, 'x-runner-protocol-version'),
        capabilities: listOf(req, 'x-runner-capabilities').join(','),
        ...(userAgent ? { userAgent } : {}),
        ...(platform ? { platform } : {}),
        ...(networkAddresses ? { runnerNetworkAddresses: networkAddresses } : {}),
      },
    });
    ws.send(JSON.stringify({ type: 'connected', runnerId }));
  };

  const admit = async (req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> => {
    const token = bearerTokenOf(req);
    if (!token) return refuse(socket, '401 Unauthorized', 'Runner bearer token is required');

    let auth: RunnerAuthContext;
    try {
      auth = await runnerService.authenticateToken(token);
    } catch (err) {
      log.warn({ err }, '[runner-agent] A runner was refused');
      return refuse(socket, '401 Unauthorized', 'Invalid runner token');
    }

    const upgradeNeeded = await findUpgradeNeeded(req, auth);
    if (upgradeNeeded) return refuse(socket, '426 Upgrade Required', upgradeNeeded);

    wss.handleUpgrade(req, socket, head, (ws) => welcome(ws, socket, req, auth));
  };

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    // Anyone can open a connection and drop it while the token is looked up. Without a listener that
    // error would end this process.
    socket.on('error', () => socket.destroy());
    if (pathOf(req) !== RUNNER_CONNECT_PATH) {
      refuse(socket, '404 Not Found', 'Nothing here');
      return;
    }
    void admit(req, socket, head).catch((err: unknown) => {
      log.error({ err }, '[runner-agent] A connection could not be set up');
      socket.destroy();
    });
  };

  server.on('upgrade', onUpgrade);
  const checking = setInterval(() => {
    void presence.check().catch((err: unknown) => {
      log.warn({ err }, '[runner-agent] The runners could not be checked; the next round tries again');
    });
  }, PRESENCE_CHECK_MS);
  checking.unref();

  return {
    close: async () => {
      clearInterval(checking);
      server.off('upgrade', onUpgrade);
      runnerConnectionRegistry.closeAll();
      wss.close();
    },
  };
};
