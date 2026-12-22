import { useState } from 'react';
import { Button, Modal, ModalContent, ModalFooter } from '@null-ai/design-tokens/ui';
import { PROOF_GRACE_DAYS, type TargetProofMethod } from '@null-ai/contracts';

import { useVerifyTargetMutation, type ScopeTarget } from '@/modules/security-ops/api';
import { targetName, targetStateOf, testingStopsOn } from '@/modules/scopes/model/targetState';
import { celebrateTargetVerified } from '@/modules/scopes/model/verificationCelebration';
import { describeError } from '@shared/lib/apiError';
import { toastService } from '@shared/services/toastService';
import { FormError } from '@shared/ui/FormField';
import { AuthorizationStatement, ProofInstructions, ProofMethodChoice } from './ProofInstructions';

interface TargetVerificationModalProps {
  open: boolean;
  target: ScopeTarget | null;
  scopeId: string;
  onClose: () => void;
}

export default function TargetVerificationModal({ open, target, scopeId, onClose }: TargetVerificationModalProps) {
  if (!open || !target) return null;
  return <VerificationDialog key={target.id} target={target} scopeId={scopeId} onClose={onClose} />;
}

/** Verify a target, cover the subdomains a file could not, or look again for a proof that went missing. */
function VerificationDialog({ target, scopeId, onClose }: {
  target: ScopeTarget;
  scopeId: string;
  onClose: () => void;
}) {
  const verifyTarget = useVerifyTargetMutation();
  const [method, setMethod] = useState<TargetProofMethod>(targetStateOf(target).next?.method ?? 'dns_txt');
  const [problem, setProblem] = useState<string | null>(null);

  const name = targetName(target);
  const provenAt = target.proofDomain ?? name;
  const missingSince = target.verified ? target.proofMissingSince : null;

  const handleVerified = () => {
    if (missingSince) {
      toastService.success('The proof is back', `${provenAt} stays verified.`);
    } else if (target.verified) {
      toastService.success('Subdomains covered', `Every name under ${name} may be tested now.`);
    } else {
      /* Hand the celebration to the app and get out of the way. It cannot live here: this dialog is
         unmounted by the refetch that the success itself triggers. */
      celebrateTargetVerified(name);
    }
    onClose();
  };

  const handleVerify = () => {
    setProblem(null);
    verifyTarget.mutate(
      { scopeId, targetId: target.id, method },
      {
        // The answer to "look now" can be "not there yet", which is not an error.
        onSuccess: ({ verified, message }) => (verified ? handleVerified() : setProblem(message)),
        onError: (error) => setProblem(describeError(error)),
      },
    );
  };

  const title = missingSince
    ? `Check ${provenAt} again`
    : target.verified ? `Cover the subdomains of ${name}` : `Verify ${name}`;

  return (
    <Modal isOpen onClose={onClose} title={title} size="md">
      <ModalContent>
        <FormError>{problem}</FormError>

        {missingSince ? (
          <p className="text-sm leading-relaxed text-foreground">
            This proof was gone when Null AI last looked. Testing stops on {testingStopsOn(missingSince)} unless it is
            back by then.
          </p>
        ) : null}

        {!target.verified && target.type === 'domain' ? <ProofMethodChoice value={method} onChange={setMethod} /> : null}

        <ProofInstructions target={provenAt} token={target.verificationToken ?? ''} method={method} />

        <p className="text-sm leading-relaxed text-muted-foreground">
          Leave it in place afterwards. Null AI looks for it every day, and stops testing {PROOF_GRACE_DAYS} days after
          it is gone.
        </p>

        {missingSince ? null : <AuthorizationStatement />}
      </ModalContent>

      <ModalFooter>
        <Button variant="outline" onClick={onClose}>Close</Button>
        <Button onClick={handleVerify} loading={verifyTarget.isPending} data-testid="target-verify-submit">
          {missingSince ? 'Check again' : 'Verify target'}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
