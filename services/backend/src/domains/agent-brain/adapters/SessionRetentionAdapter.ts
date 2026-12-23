/**
 * SessionRetentionAdapter - Drizzle/PostgreSQL implementation of SessionRetentionPort
 *
 * This adapter contains the database-specific session cleanup logic. It cleans up conversations. A
 * session that did an assessment's work holds that assessment's timeline and evidence, so no limit
 * here reaches it: assessments are kept until someone deletes them.
 *
 * @module agent-brain/adapters
 */

import { db } from '@/db/client';
import { agentSessions, runPhases, runs } from '@/db/schema';
import { sql, and, lt, isNull, type SQL } from 'drizzle-orm';
import type { SessionRetentionPort } from '../ports';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const RECENT_ACTIVITY_PROTECTION_MS = 60_000;

/** True for a session no assessment refers to: not its own, not a phase's, not a helper's. */
const belongsToNoRun = (): SQL => sql`(
  (${agentSessions.metadata} -> 'flags' -> 'securityops' ->> 'runId') IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM ${runs}
    WHERE ${runs.sessionId} = ${agentSessions.id}
      OR ${runs.plannerSessionId} = ${agentSessions.id}
      OR ${runs.executorSessionId} = ${agentSessions.id}
  )
  AND NOT EXISTS (SELECT 1 FROM ${runPhases} WHERE ${runPhases.sessionId} = ${agentSessions.id})
)`;

/**
 * Drizzle/PostgreSQL implementation of SessionRetentionPort.
 */
export class SessionRetentionAdapter implements SessionRetentionPort {
  constructor(private readonly database = db) {}

  async deleteOldSessions(cutoffDate: Date): Promise<number> {
    // Delete WHERE:
    //   last_active_at < cutoffDate
    //   AND next_attempt_at IS NULL
    //   AND it did no assessment's work
    const result = await this.database
      .delete(agentSessions)
      .where(
        and(
          lt(agentSessions.lastActiveAt, cutoffDate),
          // Not scheduled for retry
          isNull(agentSessions.nextAttemptAt),
          belongsToNoRun(),
        ),
      )
      .returning({ id: agentSessions.id });

    return result.length;
  }

  async enforceMaxCountPerUser(maxCount: number): Promise<number> {
    const recentActivityCutoff = new Date(Date.now() - RECENT_ACTIVITY_PROTECTION_MS);

    // Find and delete sessions beyond the cap per user
    // Protected: very recent activity, pending retry
    const result = await this.database.execute(sql`
      WITH ranked AS (
        SELECT 
          id,
          user_id,
          ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY last_active_at DESC) as rn
        FROM agent_sessions
        WHERE 
          last_active_at < ${recentActivityCutoff}
          AND next_attempt_at IS NULL
          AND ${belongsToNoRun()}
      ),
      to_delete AS (
        SELECT id FROM ranked WHERE rn > ${maxCount}
      )
      DELETE FROM agent_sessions WHERE id IN (SELECT id FROM to_delete)
      RETURNING id
    `);

    const rows = Array.isArray(result)
      ? result
      : (isRecord(result) && Array.isArray(result.rows) ? result.rows : []);
    return rows.length;
  }
}

/**
 * Default singleton instance for convenience.
 */
export const sessionRetentionAdapter = new SessionRetentionAdapter();
