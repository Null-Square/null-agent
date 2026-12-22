import { describe, expect, it } from 'vitest';

import { buildQuickSuggestions, type QuickSuggestionContext } from './quickSuggestions';

const baseContext: QuickSuggestionContext = {
  hasScope: true,
  nextStep: { label: 'Start an assessment', to: '/' },
  targetCount: 1,
  verifiedTargetCount: 1,
  assetsCount: 5,
  openRisksCount: 0,
  resolvedRisksCount: 0,
  criticalCount: 0,
  highCount: 0,
  activeAutomationsCount: 0,
  runnersTotal: 1,
  runnersOnline: 1,
  activeRunsCount: 0,
  canAccessPrivateRunners: true,
  canAccessAutomations: true,
};

describe('buildQuickSuggestions', () => {
  it('does not surface setup automation as a Home operational suggestion', () => {
    const suggestions = buildQuickSuggestions(
      {
        ...baseContext,
        activeAutomationsCount: 0,
        canAccessAutomations: true,
      },
      5,
    );

    expect(suggestions.map((suggestion) => suggestion.id)).not.toContain('setup_automations');
  });

  it('leads to the step that is missing, by the name it has everywhere else', () => {
    const [withoutScope] = buildQuickSuggestions({
      ...baseContext,
      hasScope: false,
      nextStep: { label: 'Continue setup', to: '/setup' },
    });
    expect(withoutScope).toMatchObject({ id: 'complete_setup', cta: 'Continue setup', to: '/setup' });

    const [unverified] = buildQuickSuggestions({
      ...baseContext,
      verifiedTargetCount: 0,
      nextStep: { label: 'Verify the target', to: '/scopes/scope-1' },
    });
    expect(unverified).toMatchObject({ id: 'verify_target', cta: 'Verify the target', to: '/scopes/scope-1' });
  });
});
