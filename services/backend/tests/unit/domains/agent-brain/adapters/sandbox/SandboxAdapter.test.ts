import { vi, describe, it, expect } from 'vitest';
import { SandboxAdapter } from '@/domains/agent-brain/adapters/sandbox';

describe('SandboxAdapter', () => {
  it('re-probes health and allows a lifecycle retry after a transient create failure', async () => {
    const manager = {
      create: vi.fn()
        .mockRejectedValueOnce(new Error('removal already in progress'))
        .mockResolvedValueOnce(undefined),
      preflight: vi.fn().mockResolvedValue(undefined),
      getAppliedPolicy: vi.fn(),
      listSandboxes: vi.fn(),
      destroy: vi.fn(),
    };

    const adapter = new SandboxAdapter(manager as any);

    await expect(adapter.create({ id: 'next-phase' } as any)).rejects.toThrow('removal already in progress');
    expect(adapter.isHealthy()).toBe(false);
    await expect(adapter.create({ id: 'next-phase' } as any)).resolves.toBeUndefined();
    expect(manager.preflight).toHaveBeenCalledTimes(1);
    expect(manager.create).toHaveBeenCalledTimes(2);
    expect(adapter.isHealthy()).toBe(true);
  });

  it('preflight resets health when successful', async () => {
    const manager = {
      preflight: vi.fn(),
    };
    const adapter = new SandboxAdapter(manager as any);
    adapter['markUnhealthy']?.(new Error('fail'));
    expect(adapter.isHealthy()).toBe(false);
    await adapter.preflight();
    expect(adapter.isHealthy()).toBe(true);
  });

  it('forwards session-removal ownership to local sandbox teardown', async () => {
    const manager = {
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    const adapter = new SandboxAdapter(manager as any);
    const session = { id: 'session-removing' } as any;

    await adapter.destroy(session, { sessionRemovalId: session.id });

    expect(manager.destroy).toHaveBeenCalledWith(
      session,
      { sessionRemovalId: session.id },
    );
  });

  it('says what to do when the sandbox is not ready, and lets go once it is', async () => {
    const preflight = vi.fn().mockRejectedValue(new Error('No such image: null-ai-sandbox:local'));
    const adapter = new SandboxAdapter({ preflight } as any);
    await expect(adapter.preflight()).rejects.toThrow('No such image');

    await expect(adapter.requireReady()).rejects.toMatchObject({
      httpStatus: 503,
      userMessage: expect.stringContaining('docker compose build sandbox-image'),
    });

    preflight.mockResolvedValue(undefined);
    await expect(adapter.requireReady()).resolves.toBeUndefined();
  });

  it('still tears down resources after the adapter becomes unhealthy', async () => {
    const manager = {
      create: vi.fn().mockRejectedValue(new Error('provision failed')),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    const adapter = new SandboxAdapter(manager as any);
    const session = { id: 'failed-session', sandboxImage: 'image' } as any;

    await expect(adapter.create(session)).rejects.toThrow('provision failed');
    expect(adapter.isHealthy()).toBe(false);
    await adapter.destroy(session);

    expect(manager.destroy).toHaveBeenCalledWith(session, {});
  });

  it('marks unhealthy when execute fails and wraps the error', async () => {
    const manager = {
      execute: vi.fn(async () => {
        throw new Error('boom');
      }),
    };
    const adapter = new SandboxAdapter(manager as any);
    const session = { id: 's1', sandboxImage: 'img' } as any;

    await expect(adapter.execute(session, 'ls')).rejects.toThrow('sandbox_unavailable: boom');
    expect(adapter.isHealthy()).toBe(false);
    await expect(adapter.execute(session, 'ls')).rejects.toThrow('sandbox_unavailable');
  });

  it('marks unhealthy when exec fails and wraps the error', async () => {
    const manager = {
      exec: vi.fn(async () => {
        throw new Error('bad');
      }),
    };
    const adapter = new SandboxAdapter(manager as any);

    await expect(adapter.exec({ sessionId: 's1' } as any)).rejects.toThrow('sandbox_unavailable: bad');
    expect(adapter.isHealthy()).toBe(false);
  });
});
