import { useProfile } from '@modules/auth/api/useProfile';
import { useModelMissing } from '@modules/model/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';

export interface NextStep {
  label: string;
  to: string;
}

/**
 * The one thing standing between this scope and its first result.
 *
 * An empty page can say more than "empty": whichever of these comes first is
 * why it is empty, and every empty page offers it the same way.
 */
export function useNextStep(): NextStep {
  const paths = useAppPaths();
  const { profile } = useProfile();
  const { activeScopeId, scopes } = useScope();
  const scope = scopes.find((candidate) => candidate.id === activeScopeId);
  const isModelMissing = useModelMissing();

  if (!scope) {
    // Setup that was put off goes on where it stopped.
    return profile?.preferences?.onboardingPostponedAt && !profile.preferences.onboardingCompletedAt
      ? { label: 'Continue setup', to: '/setup' }
      : { label: 'Add a scope', to: paths.scopesList };
  }
  if ((scope.verifiedTargetCount ?? 0) === 0) {
    return {
      label: (scope.targetCount ?? 0) > 0 ? 'Verify the target' : 'Add a target',
      to: paths.scopeDetail(scope.id),
    };
  }
  if (isModelMissing) return { label: 'Connect a model', to: paths.modelSettings };
  return { label: 'Start an assessment', to: '/' };
}
