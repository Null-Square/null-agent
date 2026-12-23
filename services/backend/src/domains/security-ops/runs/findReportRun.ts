import { eq, or } from 'drizzle-orm';
import type { DatabaseClient } from '@/db/client';
import { codeReviewReports, organizations, runs, scopes } from '@/db/schema';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export interface ReportRun {
  id: string;
  title: string | null;
  goal: string | null;
  scopeName: string | null;
  organizationName: string | null;
  /** A code review keeps its report with its findings, not as a file of its session. */
  codeReviewReport: { markdown: string; writtenAt: Date } | null;
}

/** The assessment that the report of a session belongs to: the session is its lead's, planner's or executor's. */
export const findReportRun = async (db: DatabaseClient, sessionId: string): Promise<ReportRun | undefined> => {
  if (!UUID.test(sessionId)) return undefined;
  const [run] = await db
    .select({
      id: runs.id,
      title: runs.title,
      goal: runs.goal,
      scopeName: scopes.name,
      organizationName: organizations.name,
      codeReviewReport: { markdown: codeReviewReports.markdown, writtenAt: codeReviewReports.updatedAt },
    })
    .from(runs)
    .leftJoin(scopes, eq(scopes.id, runs.scopeId))
    .leftJoin(organizations, eq(organizations.id, runs.organizationId))
    .leftJoin(codeReviewReports, eq(codeReviewReports.runId, runs.id))
    .where(or(eq(runs.sessionId, sessionId), eq(runs.plannerSessionId, sessionId), eq(runs.executorSessionId, sessionId)))
    .limit(1);
  return run;
};
