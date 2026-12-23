import type { ComplianceReadinessResponse } from '@/modules/security-ops/types';

export type ComplianceCheckState = 'passed' | 'failed' | 'needs_action' | 'needs_context' | 'not_checked';

export interface ComplianceCheck {
  frameworkKey: string;
  controlId: string;
  title: string;
  state: ComplianceCheckState;
  detail: string;
}

const OPEN_REQUESTS = ['open', 'fulfilled', 'insufficient', 'contradicted'];

/** What one assessment found out about the controls it looked at. Controls it did not touch are left out. */
export const complianceChecksOfRun = (readiness: ComplianceReadinessResponse | undefined, runId: string): ComplianceCheck[] =>
  (readiness?.frameworks ?? [])
    .flatMap((framework) =>
      framework.controls.flatMap((control): ComplianceCheck[] => {
        const check = control.controlChecks.find((candidate) => candidate.runId === runId);
        const requests = control.actionRequests.filter((request) => request.runId === runId);
        if (!check && requests.length === 0) return [];

        const about = { frameworkKey: framework.key, controlId: control.id, title: control.title };
        if (check?.verdict === 'pass') return [{ ...about, state: 'passed', detail: check.reason }];
        if (check?.verdict === 'fail') return [{ ...about, state: 'failed', detail: check.reason }];
        if (requests.some((request) => OPEN_REQUESTS.includes(request.status))) {
          return [{ ...about, state: 'needs_action', detail: requests[0].title || requests[0].reason || 'It asks you for something.' }];
        }
        if (check?.verdict === 'needs_context') return [{ ...about, state: 'needs_context', detail: check.reason }];
        return [{ ...about, state: 'not_checked', detail: check?.reason ?? 'Not checked in this assessment.' }];
      }),
    )
    .sort((a, b) => a.controlId.localeCompare(b.controlId, undefined, { numeric: true }));
