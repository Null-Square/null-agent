import { describe, expect, it } from 'vitest';

import { withRunUiFlags } from '@/interfaces/http/controllers/runPublicProjection';

describe('withRunUiFlags', () => {
  it('shows a run with the state a person reads, and without what it was started with', () => {
    const projected = withRunUiFlags({
      id: 'run-1',
      sessionId: 'session-1',
      goal: 'Assess the target',
      status: 'awaiting_approval',
      plan: '1. Look around',
      launchPayload: { params: { vars: { token: 'secret' } } },
      missionEnvelope: { internal: true },
    });

    expect(projected).toMatchObject({
      id: 'run-1',
      sessionId: 'session-1',
      activeSessionId: 'session-1',
      status: 'paused',
      pauseReason: 'approval',
      interactionType: 'plan_approval',
      awaitingPlanApproval: true,
    });
    expect(projected).not.toHaveProperty('launchPayload');
    expect(projected).not.toHaveProperty('missionEnvelope');
  });
});
