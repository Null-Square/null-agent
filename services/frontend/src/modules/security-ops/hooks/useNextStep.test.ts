import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useNextStep } from './useNextStep';

const mocks = vi.hoisted(() => ({ preferences: {}, scopes: [] as unknown[], isModelMissing: false }));

vi.mock('@modules/auth/api/useProfile', () => ({ useProfile: () => ({ profile: { preferences: mocks.preferences } }) }));
vi.mock('@modules/model/api', () => ({ useModelMissing: () => mocks.isModelMissing }));
vi.mock('@shared/contexts/ScopeContext', () => ({ useScope: () => ({ activeScopeId: 'scope-1', scopes: mocks.scopes }) }));

const nextStep = () => renderHook(() => useNextStep()).result.current;
const withScope = (targetCount: number, verifiedTargetCount: number) => {
  mocks.scopes = [{ id: 'scope-1', targetCount, verifiedTargetCount }];
};

describe('useNextStep', () => {
  beforeEach(() => {
    Object.assign(mocks, { preferences: {}, scopes: [], isModelMissing: false });
  });

  it('leads from the first scope to the first assessment', () => {
    mocks.isModelMissing = true;
    expect(nextStep()).toEqual({ label: 'Add a scope', to: '/scopes' });

    withScope(0, 0);
    expect(nextStep()).toEqual({ label: 'Add a target', to: '/scopes/scope-1' });

    withScope(1, 0);
    expect(nextStep()).toEqual({ label: 'Verify the target', to: '/scopes/scope-1' });

    withScope(2, 1);
    expect(nextStep()).toEqual({ label: 'Connect a model', to: '/settings?tab=model' });

    mocks.isModelMissing = false;
    expect(nextStep()).toEqual({ label: 'Start an assessment', to: '/' });
  });

  it('goes on with a setup that was put off', () => {
    mocks.preferences = { onboardingPostponedAt: '2026-08-01T00:00:00.000Z' };
    expect(nextStep()).toEqual({ label: 'Continue setup', to: '/setup' });
  });
});
