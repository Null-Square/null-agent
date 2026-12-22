import { useNavigate } from 'react-router-dom';
import { CelebrationOverlay } from '@null-ai/design-tokens/ui';

import {
  dismissTargetVerified,
  useTargetVerifiedCelebration,
} from '@/modules/scopes/model/verificationCelebration';

/**
 * The one mount point for the "target verified" celebration.
 *
 * Lives in `AppLayout`, above the router, because the surface that triggers it
 * is routinely unmounted by the very success it is celebrating — see
 * `verificationCelebration.ts` for the whole shape of that bug.
 */
export const TargetVerifiedCelebration = () => {
  const navigate = useNavigate();
  const celebration = useTargetVerifiedCelebration();

  return (
    <CelebrationOverlay
      open={Boolean(celebration)}
      title="Target verified"
      description={
        <>
          You showed that you control <span className="font-mono text-foreground">{celebration?.domain}</span>.
          Assessments of this scope may test it now.
        </>
      }
      actionLabel="Start an assessment"
      onAction={() => navigate('/')}
      dismissLabel="Later"
      onClose={dismissTargetVerified}
    />
  );
};
