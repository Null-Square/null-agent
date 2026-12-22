import { randomUUID } from 'crypto';
import type WebSocket from 'ws';
import { logger } from '@/shared/logger';

type RunnerMessage = Record<string, unknown> & {
  type: string;
  requestId?: string;
};

type RequestListener = (message: RunnerMessage) => void;
type DisconnectListener = () => void;

/** `lost`: the connection broke. `revoked`: the server ended it, because the runner may no longer sign in. */
export type RunnerLeaveReason = 'lost' | 'revoked';

export interface RunnerConnection {
  socket: WebSocket;
  /** The token the runner signed in with. The connection ends with it. */
  tokenId: string;
  /** Called once when the runner is gone. Not when it is back already on a newer connection. */
  onLeave: (reason: RunnerLeaveReason) => void;
}

/** Why the server ends a connection. The runner reads the number (services/shell-server/src/index.js). */
const CLOSE_SUPERSEDED = 4000;
const CLOSE_REVOKED = 4001;
const CLOSE_GOING_AWAY = 1001;
/** A runner that does not answer the goodbye within this time is cut off. */
const GOODBYE_MS = 1_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export class RunnerConnectionRegistry {
  private readonly log = logger.child({ scope: 'RunnerConnectionRegistry' });
  private readonly connections = new Map<string, RunnerConnection & { lastSignOfLife: number }>();
  /** By runner and request: a runner answers its own requests only. */
  private readonly requestListeners = new Map<string, Set<RequestListener>>();
  private readonly disconnectListeners = new Map<string, Set<DisconnectListener>>();

  register(runnerId: string, connection: RunnerConnection): void {
    const older = this.connections.get(runnerId);
    this.connections.set(runnerId, { ...connection, lastSignOfLife: Date.now() });
    if (older) {
      this.failOpenRequests(runnerId);
      this.end(older.socket, CLOSE_SUPERSEDED, 'Another runner signed in with this token');
    }
  }

  unregister(runnerId: string, socket: WebSocket): void {
    if (this.connections.get(runnerId)?.socket === socket) this.remove(runnerId, 'lost');
  }

  isConnected(runnerId: string): boolean {
    const socket = this.connections.get(runnerId)?.socket;
    return Boolean(socket && socket.readyState === socket.OPEN);
  }

  /**
   * For a runner that was deleted or whose token was replaced. From here on it gets no command, and
   * its answers do not count. With a token, only when the runner is still connected with that one.
   */
  revoke(runnerId: string, tokenId?: string): void {
    if (tokenId && this.connections.get(runnerId)?.tokenId !== tokenId) return;
    const socket = this.remove(runnerId, 'revoked');
    if (socket) this.end(socket, CLOSE_REVOKED, 'This token is no longer valid');
  }

  /** The server is stopping. That is no outage of its runners, and they sign in again when it is back. */
  closeAll(): void {
    const sockets = [...this.connections.values()].map(({ socket }) => socket);
    this.connections.clear();
    for (const socket of sockets) this.end(socket, CLOSE_GOING_AWAY, 'The server is stopping');
  }

  signOfLife(runnerId: string, socket: WebSocket): void {
    const connection = this.connections.get(runnerId);
    if (connection?.socket === socket) connection.lastSignOfLife = Date.now();
  }

  /**
   * Asks every runner whether it is still there, and drops those that stopped answering: a machine
   * that lost its power or its network never says goodbye, and commands to it would hang.
   */
  checkSignsOfLife(silentForMs: number): void {
    for (const { socket, lastSignOfLife } of [...this.connections.values()]) {
      if (Date.now() - lastSignOfLife > silentForMs) socket.terminate();
      else if (socket.readyState === socket.OPEN) socket.ping();
    }
  }

  connected(): Array<{ runnerId: string; tokenId: string; lastSignOfLife: number }> {
    return [...this.connections].map(([runnerId, { tokenId, lastSignOfLife }]) => ({
      runnerId,
      tokenId,
      lastSignOfLife,
    }));
  }

  private remove(runnerId: string, reason: RunnerLeaveReason): WebSocket | null {
    const connection = this.connections.get(runnerId);
    if (!connection) return null;
    this.connections.delete(runnerId);
    this.failOpenRequests(runnerId);
    connection.onLeave(reason);
    return connection.socket;
  }

  private end(socket: WebSocket, code: number, reason: string): void {
    socket.close(code, reason);
    setTimeout(() => socket.terminate(), GOODBYE_MS).unref();
  }

  /** What a runner was asked before its connection ended stays without an answer. */
  private failOpenRequests(runnerId: string): void {
    for (const listener of this.disconnectListeners.get(runnerId) ?? []) {
      try {
        listener();
      } catch (error) {
        this.log.warn({ err: error, runnerId }, '[runner-registry] Disconnect listener failed');
      }
    }
  }

  onRunnerDisconnect(runnerId: string, listener: DisconnectListener): () => void {
    const listeners = this.disconnectListeners.get(runnerId) ?? new Set<DisconnectListener>();
    listeners.add(listener);
    this.disconnectListeners.set(runnerId, listeners);

    return () => {
      const current = this.disconnectListeners.get(runnerId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.disconnectListeners.delete(runnerId);
      }
    };
  }

  subscribeRequest(runnerId: string, requestId: string, listener: RequestListener): () => void {
    const key = `${runnerId}/${requestId}`;
    const listeners = this.requestListeners.get(key) ?? new Set<RequestListener>();
    listeners.add(listener);
    this.requestListeners.set(key, listeners);

    return () => {
      const current = this.requestListeners.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.requestListeners.delete(key);
      }
    };
  }

  send(runnerId: string, payload: Record<string, unknown>): void {
    const socket = this.connections.get(runnerId)?.socket;
    if (!socket || socket.readyState !== socket.OPEN) {
      throw new Error(`runner_not_connected:${runnerId}`);
    }
    socket.send(JSON.stringify(payload));
  }

  async request<T extends RunnerMessage>(
    runnerId: string,
    payload: Record<string, unknown>,
    options: {
      responseTypes: string[];
      timeoutMs: number;
    },
  ): Promise<T> {
    const requestId =
      typeof payload.requestId === 'string' && payload.requestId.trim().length > 0
        ? payload.requestId.trim()
        : randomUUID();
    payload.requestId = requestId;

    return new Promise<T>((resolve, reject) => {
      let settled = false;

      const cleanup = (): void => {
        clearTimeout(timer);
        unsubscribeMessage();
        unsubscribeDisconnect();
      };

      const settle = (fn: () => void): void => {
        if (settled) return;
        settled = true;
        cleanup();
        fn();
      };

      const unsubscribeMessage = this.subscribeRequest(runnerId, requestId, (message) => {
        if (!options.responseTypes.includes(message.type)) {
          return;
        }
        settle(() => resolve(message as T));
      });

      const unsubscribeDisconnect = this.onRunnerDisconnect(runnerId, () => {
        settle(() => reject(new Error(`runner_disconnected:${runnerId}`)));
      });

      const timer = setTimeout(() => {
        settle(() => reject(new Error(`runner_request_timeout:${requestId}`)));
      }, Math.max(1_000, options.timeoutMs));

      try {
        this.send(runnerId, payload);
      } catch (error) {
        settle(() => reject(error));
      }
    });
  }

  handleIncomingMessage(runnerId: string, socket: WebSocket, raw: unknown): void {
    if (this.connections.get(runnerId)?.socket !== socket) return;
    try {
      const text =
        typeof raw === 'string'
          ? raw
          : Buffer.isBuffer(raw)
            ? raw.toString('utf-8')
            : '';
      if (!text) {
        return;
      }

      const parsed = JSON.parse(text) as unknown;
      if (!isRecord(parsed) || typeof parsed.type !== 'string') {
        this.log.warn({ runnerId }, '[runner-registry] Ignoring malformed runner message');
        return;
      }

      const message = parsed as RunnerMessage;
      if (typeof message.requestId !== 'string' || message.requestId.trim().length === 0) {
        return;
      }

      const listeners = this.requestListeners.get(`${runnerId}/${message.requestId}`);
      if (!listeners || listeners.size === 0) {
        return;
      }

      for (const listener of listeners) {
        try {
          listener(message);
        } catch (error) {
          this.log.warn(
            { err: error, runnerId, requestId: message.requestId },
            '[runner-registry] Request listener failed',
          );
        }
      }
    } catch (error) {
      this.log.warn({ err: error, runnerId }, '[runner-registry] Failed to handle runner message');
    }
  }
}

export const runnerConnectionRegistry = new RunnerConnectionRegistry();
