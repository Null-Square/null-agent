import type { SessionState, SandboxPolicySummary } from '../domain/types';

export interface SandboxProvisioningPort {
  create(session: SessionState): Promise<void>;
  /** Ends the commands of a session. Its sandbox stays. */
  stop(session: SessionState, reason?: string): Promise<void>;
  destroy(session: SessionState): Promise<void>;
  /** Removes every sandbox of a run, with all that runs in them. */
  removeRunSandboxes(runId: string): Promise<void>;
  getPolicy(sessionId: string): Promise<SandboxPolicySummary | undefined>;
}

