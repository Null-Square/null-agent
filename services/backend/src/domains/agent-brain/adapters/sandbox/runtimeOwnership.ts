import type { SessionState } from '../../domain/types';

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

const asNonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;

/** Whose container it is. The labels are how a container is found again after a restart. */
export const sandboxLabels = (
  session: Pick<SessionState, 'id' | 'flags' | 'coordination'>,
  runtimeKind: 'sandbox' | 'sidecar',
): Record<string, string> => {
  const runId = asNonEmptyString(asRecord(session.flags?.securityops)?.runId);
  const workerTaskId =
    session.coordination?.role === 'worker' ? asNonEmptyString(session.coordination.parentTaskId) : undefined;
  return {
    'nullai.sandbox': 'true',
    'nullai.runtime-kind': runtimeKind,
    'nullai.session-id': session.id,
    ...(runId ? { 'nullai.run-id': runId } : {}),
    ...(workerTaskId ? { 'nullai.worker-task-id': workerTaskId } : {}),
  };
};
