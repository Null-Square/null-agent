import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { authClient } from '@/modules/auth/api/authClient';
import { useModelConnectionQuery } from '@modules/model';
import {
  scopeTargetsQueryOptions,
  useCreateScopeMutation,
  useScopesQuery,
  useScopeTargetsQuery,
  useUpdateOrganizationMutation,
  useUpdateScopeMutation,
} from '@modules/security-ops/api';
import { useScope } from '@shared/contexts/ScopeContext';
import { ApiError, describeError, ERROR_CODES } from '@shared/lib/apiError';
import { toastService } from '@shared/services/toastService';
import {
  AUTHORIZE_STEP,
  EMPTY_FORM,
  MODEL_STEP,
  ORGANIZATION_CHECKPOINT,
  ORGANIZATION_STEP,
  WEBSITE_CHECKPOINT,
  WEBSITE_STEP,
  getStepAfterModel,
  hasOrganization,
  readWebsite,
} from './onboardingProgress';
import type { OnboardingProgress, SetupFormData } from './types';
import { useProofLookup } from './useProofLookup';

/** The website as a target of a scope. */
interface WebsiteTarget {
  scopeId: string;
  targetId: string;
}

/**
 * What setup knows and does, one screen after the other.
 *
 * Only what was typed lives here. Whether the website is a target yet, what to publish for it and
 * whether it is verified are read from the server, so a reload or a second tab shows the same.
 */
export function useSetup(startStep: number, saved: OnboardingProgress | null) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setActiveScopeId } = useScope();

  const [step, setStep] = useState(startStep);
  const [completedStep, setCompletedStep] = useState(saved?.lastCompletedStep ?? 0);
  const [form, setForm] = useState<SetupFormData>(saved?.formData ?? EMPTY_FORM);
  const [scopeId, setScopeId] = useState(saved?.scopeId ?? null);
  const [isBusy, setIsBusy] = useState(false);

  const { data: model } = useModelConnectionQuery();
  const { data: scopes } = useScopesQuery();
  const { data: targets } = useScopeTargetsQuery(scopeId ?? '');
  const updateOrganization = useUpdateOrganizationMutation();
  const createScope = useCreateScopeMutation();
  const updateScope = useUpdateScopeMutation();
  const proof = useProofLookup();

  const { website } = readWebsite(form.targetValue);
  const target = targets?.find(({ type, value }) => type === 'domain' && value === website) ?? null;
  const websiteTarget: WebsiteTarget | null = scopeId && target ? { scopeId, targetId: target.id } : null;

  const updateForm = (changes: Partial<SetupFormData>) => {
    setForm((previous) => ({ ...previous, ...changes }));
    // What was said about the last website, or the other way to prove it, is no longer about this one.
    proof.stop();
  };

  const saveProgress = async (
    checkpoint: number,
    ids: WebsiteTarget | null,
    ending?: 'onboardingCompletedAt' | 'onboardingPostponedAt',
  ): Promise<void> => {
    const now = new Date().toISOString();
    const progress: OnboardingProgress = {
      version: 1,
      lastCompletedStep: Math.max(completedStep, checkpoint),
      formData: form,
      scopeId: ids?.scopeId ?? null,
      targetId: ids?.targetId ?? null,
      updatedAt: now,
    };
    await authClient.updateProfile({
      preferences: { ...(ending ? { [ending]: now } : {}), onboardingProgress: progress },
    });
    setCompletedStep(progress.lastCompletedStep);
    // Other pages offer to continue setup, or no longer do.
    if (ending) await queryClient.invalidateQueries({ queryKey: ['profile'] });
  };

  /** Makes the website a target of the scope setup is about, and that scope if there is none. */
  const ensureWebsiteTarget = async (): Promise<WebsiteTarget> => {
    if (!website) throw new ApiError(ERROR_CODES.VALIDATION_MISSING_REQUIRED, 'Enter the website you want to test.');
    const name = `${website} Website`;
    const wanted = { type: 'domain' as const, value: website };

    let ids: WebsiteTarget | null = null;
    const emptyScope = scopes?.find((scope) => scope.status !== 'archived' && scope.targetCount === 0);
    const existingScopeId = scopeId ?? emptyScope?.id;
    if (existingScopeId) {
      const readTargets = () => queryClient.fetchQuery({ ...scopeTargetsQueryOptions(existingScopeId), staleTime: 0 });
      let current = await readTargets();
      if (!current.some(({ value }) => value === website)) {
        // A website typed earlier makes room for this one, in the same request.
        const earlier = current.filter(({ type }) => type === 'domain');
        await updateScope.mutateAsync({
          id: existingScopeId,
          name,
          targets: { add: [wanted], remove: earlier.map(({ id }) => id) },
        });
        current = await readTargets();
      }
      const made = current.find(({ value }) => value === website);
      if (made) ids = { scopeId: existingScopeId, targetId: made.id };
    } else {
      const { id, targets: created = [] } = await createScope.mutateAsync({ name, targets: [wanted] });
      queryClient.setQueryData(scopeTargetsQueryOptions(id).queryKey, created);
      if (created[0]) ids = { scopeId: id, targetId: created[0].id };
    }
    if (!ids) throw new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The website was not added. Try again.');

    setScopeId(ids.scopeId);
    await saveProgress(WEBSITE_CHECKPOINT, ids);
    return ids;
  };

  const whileBusy = async (work: () => Promise<void>): Promise<void> => {
    setIsBusy(true);
    try {
      await work();
    } finally {
      setIsBusy(false);
    }
  };

  /** Shows what to publish. That needs a target: what to publish is made for it. */
  const showInstructions = () =>
    whileBusy(async () => {
      try {
        await ensureWebsiteTarget();
        proof.stop();
      } catch (error) {
        proof.stop(describeError(error));
      }
    });

  const verifyWebsite = () =>
    whileBusy(async () => {
      if (websiteTarget) await proof.look({ ...websiteTarget, method: form.domainVerificationMethod });
    });

  const saveOrganization = () =>
    whileBusy(async () => {
      try {
        await updateOrganization.mutateAsync({ name: form.orgName.trim() });
        await saveProgress(ORGANIZATION_CHECKPOINT, websiteTarget);
        setStep(WEBSITE_STEP);
      } catch (error) {
        toastService.error('Could not save your organization', describeError(error));
      }
    });

  const finish = () =>
    whileBusy(async () => {
      try {
        const ids = await ensureWebsiteTarget();
        // Showing control of a website and warranting that it may be tested are two claims, made on
        // two screens. So this is a write of its own.
        await updateScope.mutateAsync({ id: ids.scopeId, authorization: { accepted: true as const } });
        await saveProgress(WEBSITE_CHECKPOINT, ids, 'onboardingCompletedAt');
        setActiveScopeId(ids.scopeId);
        await queryClient.invalidateQueries({ queryKey: ['scopes'] });
        toastService.success(
          'Setup complete',
          target?.verified
            ? 'Your verified website is ready.'
            : 'Your website was added. You can verify it from the dashboard.',
        );
        navigate('/');
      } catch (error) {
        toastService.error('Could not finish the setup', describeError(error));
      }
    });

  /** Every page opens without setup from now on, and setup goes on here whenever they come back. */
  const setUpLater = () =>
    whileBusy(async () => {
      try {
        await saveProgress(completedStep, websiteTarget, 'onboardingPostponedAt');
        navigate('/');
      } catch (error) {
        toastService.error('Could not leave the setup', describeError(error));
      }
    });

  const next = async (): Promise<void> => {
    if (step === MODEL_STEP) return setStep(getStepAfterModel(completedStep));
    if (step === ORGANIZATION_STEP) return saveOrganization();
    if (step === WEBSITE_STEP) return setStep(AUTHORIZE_STEP);
    return finish();
  };

  const canGoOn =
    step === MODEL_STEP ? Boolean(model?.connection) : step === ORGANIZATION_STEP ? hasOrganization(form) : website !== null;

  return {
    step,
    form,
    updateForm,
    website,
    token: target?.verificationToken ?? null,
    isVerified: target?.verified ?? false,
    proof,
    isBusy,
    canGoOn: canGoOn && !isBusy,
    next,
    back: () => setStep(step - 1),
    setUpLater,
    showInstructions,
    verifyWebsite,
  };
}
