import type WebSocket from 'ws';
import type { AuditService } from '@/domains/security-ops/audit/AuditService';
import { recordAudit } from '@/domains/security-ops/audit/recordAudit';
import { logger } from '@/shared/logger';
import type { RunnerConnectionRegistry, RunnerLeaveReason } from './RunnerConnectionRegistry';
import type { RunnerAuthContext, RunnerService } from './RunnerService';

/** How often every runner is asked for a sign of life. */
export const PRESENCE_CHECK_MS = 15_000;
const SILENT_FOR_MS = 5 * PRESENCE_CHECK_MS;

export interface RunnerIntroduction {
  version: string;
  ipAddress: string | null;
  metadata: Record<string, string>;
}

/**
 * Private runners come and go: their machine restarts, their network breaks, their token is replaced.
 * This writes it down, and lets the work that needs a runner wait for it.
 */
export class RunnerPresenceService {
  private readonly log = logger.child({ scope: 'RunnerPresence' });
  private lastCheckAt = new Date(0);

  constructor(
    private readonly deps: {
      runners: Pick<
        RunnerService,
        'markOnline' | 'markOffline' | 'dropConnectionsWithoutToken' | 'touchHeartbeats'
      >;
      connections: RunnerConnectionRegistry;
      audit: Pick<AuditService, 'log'>;
      pauseWork: (runnerId: string) => Promise<void>;
    },
  ) {}

  async arrive(auth: RunnerAuthContext, socket: WebSocket, introduction: RunnerIntroduction): Promise<void> {
    this.deps.connections.register(auth.runnerId, {
      socket,
      tokenId: auth.tokenId,
      onLeave: (reason) => void this.leave(auth, reason),
    });
    await this.attempt(auth, 'note that a runner is there', this.deps.runners.markOnline(auth, introduction));
    await this.audit(auth, 'runner.connected', {
      ipAddress: introduction.ipAddress,
      version: introduction.version,
    });
  }

  /** Who is still there, and who may no longer be? */
  async check(): Promise<void> {
    const since = this.lastCheckAt;
    this.lastCheckAt = new Date();
    this.deps.connections.checkSignsOfLife(SILENT_FOR_MS);
    await this.deps.runners.dropConnectionsWithoutToken();
    await this.deps.runners.touchHeartbeats(since);
  }

  private async leave(auth: RunnerAuthContext, reason: RunnerLeaveReason): Promise<void> {
    await Promise.all([
      this.attempt(auth, 'pause the work of a runner', this.deps.pauseWork(auth.runnerId)),
      this.attempt(auth, 'note that a runner left', this.deps.runners.markOffline(auth.runnerId, reason)),
      this.audit(auth, 'runner.disconnected', { reason }),
    ]);
  }

  private async attempt(auth: RunnerAuthContext, what: string, work: Promise<void>): Promise<void> {
    await work.catch((err: unknown) => {
      this.log.warn({ err, runnerId: auth.runnerId }, `[runners] Could not ${what}`);
    });
  }

  private audit(auth: RunnerAuthContext, action: string, metadata: Record<string, unknown>): Promise<void> {
    return recordAudit(this.deps.audit, {
      organizationId: auth.organizationId,
      actorId: auth.runnerId,
      actorType: 'runner',
      action,
      resourceType: 'runner',
      resourceId: auth.runnerId,
      metadata,
    });
  }
}
