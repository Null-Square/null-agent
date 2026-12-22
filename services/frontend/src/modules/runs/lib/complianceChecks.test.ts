import { describe, expect, it } from 'vitest';
import type { ComplianceReadinessResponse } from '@/modules/security-ops/types';
import { complianceChecksOfRun } from './complianceChecks';

const control = (id: string, parts: { checks?: object[]; requests?: object[] }) => ({
  id, title: `Control ${id}`, controlChecks: parts.checks ?? [], actionRequests: parts.requests ?? [],
});
const readiness = (...controls: object[]) =>
  ({ frameworks: [{ key: 'soc2', controls }] }) as unknown as ComplianceReadinessResponse;

describe('complianceChecksOfRun', () => {
  it('lists what this assessment checked, in the order of the controls', () => {
    const checks = complianceChecksOfRun(
      readiness(
        control('CC6.10', { checks: [{ runId: 'run-1', verdict: 'fail', reason: 'Open port' }] }),
        control('CC6.2', { checks: [{ runId: 'run-1', verdict: 'pass', reason: 'MFA is on' }] }),
        control('CC7.1', { checks: [{ runId: 'another', verdict: 'pass', reason: 'Not ours' }] }),
      ),
      'run-1',
    );

    expect(checks.map(({ controlId, state, detail }) => [controlId, state, detail])).toEqual([
      ['CC6.2', 'passed', 'MFA is on'],
      ['CC6.10', 'failed', 'Open port'],
    ]);
  });

  it('asks before it says that something is unclear', () => {
    const [open, unclear, untouched] = complianceChecksOfRun(
      readiness(
        control('1', {
          checks: [{ runId: 'run-1', verdict: 'needs_context', reason: 'Which system?' }],
          requests: [{ runId: 'run-1', status: 'open', title: 'Upload the access list' }],
        }),
        control('2', { checks: [{ runId: 'run-1', verdict: 'needs_context', reason: 'Which system?' }] }),
        control('3', { requests: [{ runId: 'run-1', status: 'cancelled', title: 'No longer needed' }] }),
      ),
      'run-1',
    );

    expect(open).toMatchObject({ state: 'needs_action', detail: 'Upload the access list' });
    expect(unclear).toMatchObject({ state: 'needs_context', detail: 'Which system?' });
    expect(untouched).toMatchObject({ state: 'not_checked' });
  });

  it('is empty while the results are not there', () => {
    expect(complianceChecksOfRun(undefined, 'run-1')).toEqual([]);
  });
});
