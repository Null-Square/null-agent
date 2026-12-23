import type { TargetProofMethod } from '@null-ai/contracts';

/** What the person typed. Saved with the progress, so setup goes on where they left it. */
export type SetupFormData = {
  orgName: string;
  /** The website as it was typed. */
  targetValue: string;
  domainVerificationMethod: TargetProofMethod;
};

export interface OnboardingProgress {
  version: 1;
  lastCompletedStep: number;
  formData: SetupFormData;
  scopeId: string | null;
  targetId: string | null;
  updatedAt: string;
}
