import {
  isDomainName,
  isTargetProofMethod,
  networkTargetKind,
  normalizeVerificationDomain,
} from '@null-ai/contracts';
import type { OnboardingProgress, SetupFormData } from './types';

/* Four screens: the model, the organization, the website, the authorization. */
export const MODEL_STEP = 1;
export const ORGANIZATION_STEP = 2;
export const WEBSITE_STEP = 3;
export const AUTHORIZE_STEP = 4;

/* Checkpoints are writes, not screens. There are two: the organization, and
   the scope with the website as its target. Authorizing finishes setup, so it
   needs none. The model is not a checkpoint: its truth is the connection the
   server holds. */
export const ORGANIZATION_CHECKPOINT = 1;
export const WEBSITE_CHECKPOINT = 2;

const clampCompletedStep = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(Math.max(Math.trunc(value), 0), WEBSITE_CHECKPOINT);
};

export const EMPTY_FORM: SetupFormData = {
  orgName: '',
  targetValue: '',
  domainVerificationMethod: 'dns_txt',
};

export const hasOrganization = (data: SetupFormData): boolean => data.orgName.trim() !== '';

/** The website in what was typed, or what is wrong with it once there is enough to tell. */
export const readWebsite = (typed: string): { website: string | null; problem: string | null } => {
  const host = normalizeVerificationDomain(typed);
  if (networkTargetKind(host)) {
    return { website: null, problem: 'Start with a website. You can add addresses and networks to the scope afterwards.' };
  }
  if (isDomainName(host)) return { website: host, problem: null };
  return { website: null, problem: host.length > 3 ? 'Enter a website like example.com.' : null };
};

const getValidatedCompletedStep = (progress: OnboardingProgress): number => {
  const reported = clampCompletedStep(progress.lastCompletedStep);
  if (reported < ORGANIZATION_CHECKPOINT || !hasOrganization(progress.formData)) return 0;
  const hasTarget = readWebsite(progress.formData.targetValue).website && progress.scopeId && progress.targetId;
  return hasTarget ? reported : ORGANIZATION_CHECKPOINT;
};

/** Saved progress as far as it still holds together: a step counts only with what it left behind. */
export const readProgress = (saved: unknown): OnboardingProgress | null => {
  if (!saved || typeof saved !== 'object') return null;
  const { lastCompletedStep, formData, scopeId, targetId, updatedAt } = saved as Partial<OnboardingProgress>;
  if (!formData || typeof formData !== 'object') return null;
  const progress: OnboardingProgress = {
    version: 1,
    lastCompletedStep: clampCompletedStep(lastCompletedStep),
    formData: {
      orgName: formData.orgName ?? EMPTY_FORM.orgName,
      targetValue: formData.targetValue ?? EMPTY_FORM.targetValue,
      domainVerificationMethod: isTargetProofMethod(formData.domainVerificationMethod)
        ? formData.domainVerificationMethod
        : EMPTY_FORM.domainVerificationMethod,
    },
    scopeId: scopeId ?? null,
    targetId: targetId ?? null,
    updatedAt: updatedAt ?? '',
  };
  const completed = getValidatedCompletedStep(progress);
  return {
    ...progress,
    lastCompletedStep: completed,
    ...(completed < WEBSITE_CHECKPOINT ? { scopeId: null, targetId: null } : {}),
  };
};

/**
 * Where setup goes on after the model. A website that was already entered is shown again: whoever
 * left to publish its proof comes back for exactly that.
 */
export const getStepAfterModel = (lastCompletedStep: number): number =>
  lastCompletedStep < ORGANIZATION_CHECKPOINT ? ORGANIZATION_STEP : WEBSITE_STEP;

/** Where setup opens: on the model for a new setup or one without a model, else where it was left. */
export const getOnboardingResumeStep = (lastCompletedStep: number, modelConnected: boolean): number =>
  modelConnected && lastCompletedStep > 0 ? getStepAfterModel(lastCompletedStep) : MODEL_STEP;
