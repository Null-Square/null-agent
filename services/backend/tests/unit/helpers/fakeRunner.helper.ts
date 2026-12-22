import { EventEmitter } from 'node:events';
import { vi } from 'vitest';
import type WebSocket from 'ws';
import type {
  RunnerConnectionRegistry,
  RunnerLeaveReason,
} from '@/domains/security-ops/runners/RunnerConnectionRegistry';

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: Array<Record<string, unknown> & { requestId?: string }> = [];
  readonly ping = vi.fn();
  readonly close = vi.fn(() => { this.readyState = 2; });
  readonly terminate = vi.fn(() => { this.readyState = 3; });

  send(payload: string): void {
    this.sent.push(JSON.parse(payload) as Record<string, unknown>);
  }
}

/** A private runner that is connected to `registry`. */
export const connectFakeRunner = (
  registry: RunnerConnectionRegistry,
  runnerId = 'runner-1',
  tokenId = 'token-1',
) => {
  const fake = new FakeSocket();
  const socket = fake as unknown as WebSocket;
  const onLeave = vi.fn<(reason: RunnerLeaveReason) => void>();
  registry.register(runnerId, { socket, tokenId, onLeave });

  return {
    fake,
    socket,
    onLeave,
    /** What the server asked last. */
    lastRequest: () => fake.sent.at(-1) ?? {},
    /** Says something to the server; without a `requestId`, about its last request. */
    say: (message: Record<string, unknown>) => {
      const requestId = message.requestId ?? fake.sent.at(-1)?.requestId;
      registry.handleIncomingMessage(runnerId, socket, JSON.stringify({ requestId, ...message }));
    },
    loseConnection: () => registry.unregister(runnerId, socket),
  };
};
