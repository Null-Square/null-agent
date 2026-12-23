import type { SessionState, SandboxPolicySummary } from '../../domain/types';
import type {
  SandboxStreamCallbacks,
  ExecOptions,
  ExecResult,
  ManagedShellJobCheckOptions,
  ManagedShellJobResult,
  ManagedShellJobStartOptions,
  SandboxDestroyOptions,
  SandboxListEntry,
} from './types';
import { type SandboxManager } from './SandboxManager';
import type { SessionStore } from '../../application/core/SessionStore';
import { logger } from '@/shared/logger';
import { ErrorFactory, toSafeError } from '@/shared/errors';

/**
 * Adapter that exposes SandboxManager through port interfaces.
 */
export class SandboxAdapter {
  private healthy = true;
  private lastError?: string;
  private readonly log = logger.child({ scope: 'SandboxAdapter' });
  private sessionStore?: SessionStore;

  constructor(private readonly manager: SandboxManager) {}

  private async ensureHealthy(): Promise<void> {
    if (!this.healthy) {
      // Health is a circuit, not a permanent process-wide fuse. A provisioning operation can
      // lose a race with container teardown even though Docker itself is healthy a moment later.
      // Re-probe before rejecting new work so the normal lifecycle retry can recover.
      try {
        await this.preflight();
      } catch {
        const error = new Error('sandbox_unavailable') as Error & {
          details?: string;
        };
        error.details = this.lastError;
        throw error;
      }
    }
  }

  private markUnhealthy(error: unknown): void {
    this.healthy = false;
    this.lastError = toSafeError(error).message;
  }

  isHealthy(): boolean {
    return this.healthy;
  }

  /** Before an assessment starts: refuses it in words when the sandbox cannot start either. */
  async requireReady(): Promise<void> {
    try {
      await this.ensureHealthy();
    } catch (error: unknown) {
      throw ErrorFactory.internal.dependencyFailed('sandbox', {
        cause: toSafeError(error),
        context: { reason: this.lastError },
        userMessage:
          'The sandbox is not ready, so nothing was started. Check that Docker is running and that the sandbox image ' +
          'is there ("docker compose build sandbox-image" builds it), then try again.',
      });
    }
  }

  getManager(): SandboxManager {
    return this.manager;
  }

  async preflight(): Promise<void> {
    try {
      const managerWithPreflight = this.manager as SandboxManager & {
        preflight?: () => Promise<void>;
      };
      if (typeof managerWithPreflight.preflight === 'function') {
        await managerWithPreflight.preflight();
      }
      this.healthy = true;
    } catch (error: unknown) {
      this.markUnhealthy(error);
      throw error;
    }
  }

  bindSessionStore(sessionStore: SessionStore): void {
    this.sessionStore = sessionStore;
    const managerWithBinder = this.manager as SandboxManager & {
      bindSessionStore?: (store: SessionStore) => void;
    };
    if (typeof managerWithBinder.bindSessionStore === 'function') {
      managerWithBinder.bindSessionStore(sessionStore);
    }
  }

  async create(session: SessionState): Promise<void> {
    await this.ensureHealthy();
    try {
      await this.manager.create(session);
    } catch (error: unknown) {
      const originalMessage = toSafeError(error).message;
      this.log.error(
        {
          err: error,
          sessionId: session.id,
          sandboxImage: session.sandboxImage,
        },
        '[SandboxAdapter] Failed to create sandbox - ORIGINAL CAUSE: ' + originalMessage,
      );
      this.markUnhealthy(error);
      const sandboxError = new Error(`sandbox_unavailable: ${originalMessage}`) as Error & {
        cause?: unknown;
        sessionId?: string;
        sandboxImage?: string;
      };
      sandboxError.cause = error;
      sandboxError.sessionId = session.id;
      sandboxError.sandboxImage = session.sandboxImage;
      throw sandboxError;
    }
  }

  async getPolicy(sessionId: string): Promise<SandboxPolicySummary | undefined> {
    await this.ensureHealthy();
    return this.manager.getAppliedPolicy(sessionId);
  }

  async destroy(session: SessionState, options: SandboxDestroyOptions = {}): Promise<void> {
    // Teardown must remain available after an execution/provisioning fault.
    // Health gates protect new work; using them to skip destroy silently leaks
    // the very resource that may have caused the adapter to become unhealthy.
    await this.manager.destroy(session, options);
  }

  async destroySandbox(session: SessionState): Promise<void> {
    await this.manager.destroy(session);
  }

  async listSandboxes(): Promise<SandboxListEntry[]> {
    await this.ensureHealthy();
    return this.manager.listSandboxes();
  }

  /** Like `destroy`, it does not ask whether Docker is well: a fault is when leftovers matter most. */
  async removeRunSandboxes(runId: string): Promise<void> {
    await this.manager.removeRunSandboxes(runId);
  }

  getContainerId(sessionId: string): string | undefined {
    if (!this.healthy) return undefined;
    return this.manager.getContainerId(sessionId);
  }

  getAppliedPolicy(sessionId: string) {
    return this.manager.getAppliedPolicy(sessionId);
  }

  // passthrough exec helpers
  async execute(
    session: SessionState,
    command: string,
    callbacks: SandboxStreamCallbacks = {},
    timeoutMs?: number,
    signal?: AbortSignal,
  ): Promise<{
    success: boolean;
    stdout: string;
    stderr: string;
    code: number | null;
    timedOut?: boolean | undefined;
    aborted?: boolean | undefined;
    abortReason?: string | undefined;
    artifacts?: ExecResult['artifacts'];
  }> {
    await this.ensureHealthy();
    try {
      return await this.manager.execute(session, command, callbacks, timeoutMs, signal);
    } catch (error: unknown) {
      const originalMessage = toSafeError(error).message;
      this.log.error(
        { err: error, sessionId: session.id },
        '[SandboxAdapter] Failed to execute command - ORIGINAL CAUSE: ' + originalMessage,
      );
      this.markUnhealthy(error);
      const sandboxError = new Error(`sandbox_unavailable: ${originalMessage}`) as Error & { cause?: unknown };
      sandboxError.cause = error;
      throw sandboxError;
    }
  }

  async exec(
    options: ExecOptions & {
      session?: SessionState;
      sessionId?: string;
      containerId?: string;
    },
  ): Promise<ExecResult> {
    await this.ensureHealthy();
    try {
      return await this.manager.exec(options);
    } catch (error: unknown) {
      const originalMessage = toSafeError(error).message;
      this.log.error(
        { err: error, sessionId: options.sessionId },
        '[SandboxAdapter] Failed to exec command - ORIGINAL CAUSE: ' + originalMessage,
      );
      this.markUnhealthy(error);
      const sandboxError = new Error(`sandbox_unavailable: ${originalMessage}`) as Error & { cause?: unknown };
      sandboxError.cause = error;
      throw sandboxError;
    }
  }

  async startManagedShellJob(
    session: SessionState,
    command: string,
    options: ManagedShellJobStartOptions = {},
  ): Promise<ManagedShellJobResult> {
    await this.ensureHealthy();
    return this.manager.startManagedShellJob(session, command, options);
  }

  async checkManagedShellJob(
    session: SessionState,
    jobId: string,
    options: ManagedShellJobCheckOptions = {},
  ): Promise<ManagedShellJobResult> {
    await this.ensureHealthy();
    return this.manager.checkManagedShellJob(session, jobId, options);
  }

  async cancelManagedShellJob(session: SessionState, jobId: string, reason?: string): Promise<ManagedShellJobResult> {
    await this.ensureHealthy();
    return this.manager.cancelManagedShellJob(session, jobId, reason);
  }

  async stop(session: SessionState, reason?: string): Promise<void> {
    await this.manager.stop(session, reason);
  }

  async runSidecar(options: {
    session?: SessionState;
    sessionId?: string;
    name?: string;
    image?: string;
    command?: string[];
    env?: Record<string, string>;
    capabilityProfile?: string;
  }) {
    await this.ensureHealthy();
    const { session, sessionId, ...rest } = options;
    return this.manager.runSidecar({
      session: session ?? this.resolveSession(sessionId) ?? undefined,
      sessionId,
      ...rest,
    });
  }

  async stopSidecars(sessionId: string, containerId?: string): Promise<void> {
    await this.ensureHealthy();
    return this.manager.stopSidecars(sessionId, containerId);
  }

  async writeFile(session: SessionState, targetPath: string, content: string | Buffer): Promise<void> {
    await this.ensureHealthy();
    return this.manager.writeFile(session, targetPath, content);
  }

  async readFile(session: SessionState, targetPath: string, maxBytes?: number): Promise<Buffer> {
    await this.ensureHealthy();
    return this.manager.readFile(session, targetPath, maxBytes);
  }

  async statFile(
    session: SessionState,
    targetPath: string,
  ): Promise<{
    exists: boolean;
    isFile: boolean;
    sizeBytes: number;
    mtimeMs: number | null;
    isSymbolicLink: boolean | null;
  }> {
    await this.ensureHealthy();
    const stat = await this.manager.stat(session, targetPath);
    return {
      exists: true,
      isFile: stat.isDirectory !== true,
      sizeBytes: stat.size,
      mtimeMs: typeof stat.mtimeMs === 'number' ? stat.mtimeMs : null,
      isSymbolicLink: stat.isSymbolicLink,
    };
  }

  private resolveSession(sessionId?: string): SessionState | null {
    if (!sessionId || !this.sessionStore) {
      return null;
    }
    return this.sessionStore.get(sessionId) ?? null;
  }
}
