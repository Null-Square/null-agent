import { describe, expect, it } from 'vitest';
import { queuedReasonLabel } from './queuePresentation';

describe('queuedReasonLabel', () => {
  it('says what the assessment waits for', () => {
    expect(queuedReasonLabel('waiting_for_plan_slot')).toMatch(/starts by itself when one of them is done/);
    expect(queuedReasonLabel('preparing_secure_environment')).toBe('It is being prepared and starts in a moment.');
    expect(queuedReasonLabel('launch_recovered')).toMatch(/started again by itself/);
  });

  it('does not promise a start that cannot happen', () => {
    expect(queuedReasonLabel('unable_to_schedule_safely')).toBe('It needs more memory than this computer has.');
  });

  it.each(['waiting_for_capacity', 'a_reason_of_a_later_version', null, undefined])('has an answer for %s', (reason) => {
    expect(queuedReasonLabel(reason)).toMatch(/^This computer is busy/);
  });
});
