import type { RunWorkflowDiscipline } from '@/db/schema';

/** What a session of an assessment carries in `flags.securityops`. */
export const createRunSecurityOpsFlags = (params: {
  organizationId: string;
  scopeId: string;
  runId?: string;
  workflowDiscipline?: RunWorkflowDiscipline;
  extra?: Record<string, unknown>;
}): Record<string, unknown> => ({
  organizationId: params.organizationId,
  scopeId: params.scopeId,
  ...(params.runId ? { runId: params.runId } : {}),
  workflowDiscipline: params.workflowDiscipline ?? 'pentest',
  ...params.extra,
});
