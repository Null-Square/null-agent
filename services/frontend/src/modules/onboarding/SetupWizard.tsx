import { useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, CellIcon, type CellIconName } from '@null-ai/design-tokens/ui';
import { useSearchParams } from 'react-router-dom';

import { authClient } from '@/modules/auth/api/authClient';
import { fetchModelOverview, modelConnectionQueryKey } from '@modules/model';
import { useOrganizationQuery } from '@modules/security-ops/api';
import { cn } from '@shared/lib/utils';
import { LoadError } from '@shared/ui/LoadState';
import {
  AUTHORIZE_STEP,
  MODEL_STEP,
  ORGANIZATION_STEP,
  WEBSITE_STEP,
  getOnboardingResumeStep,
  readProgress,
} from './onboardingProgress';
import Step1Organization from './steps/Step1Organization';
import Step2Target from './steps/Step2Target';
import Step3Authorize from './steps/Step3Authorize';
import StepModel from './steps/StepModel';
import type { OnboardingProgress } from './types';
import { useSetup } from './useSetup';

// Each step names its subject with the icon that page uses everywhere else,
// so the wizard is recognisably about the same things the product is about.
const STEPS = [
  {
    id: MODEL_STEP,
    icon: 'integrations',
    label: 'Model',
    title: 'Connect a model',
    description: 'Null thinks with a model you choose. You can change it later in Settings.',
  },
  {
    id: ORGANIZATION_STEP,
    icon: 'orgs',
    label: 'Organization',
    title: 'Name your organization',
    description: 'The company or team you test for. You can change it later.',
  },
  {
    id: WEBSITE_STEP,
    icon: 'website-watch',
    label: 'Website',
    title: 'Add your website',
    description: 'Enter a website you own, or that its owner has authorized you to test. Nothing is tested until you show that you control it.',
  },
  {
    id: AUTHORIZE_STEP,
    icon: 'lock-open',
    label: 'Authorization',
    title: 'Authorize the assessment',
    description: 'One last thing: confirm you are permitted to have this website tested.',
  },
] as const satisfies ReadonlyArray<{ id: number; icon: CellIconName; label: string; title: string; description: string }>;

const isModelConnected = async (queryClient: QueryClient): Promise<boolean> => {
  try {
    const overview = await queryClient.fetchQuery({ queryKey: modelConnectionQueryKey, queryFn: fetchModelOverview });
    return Boolean(overview.connection);
  } catch {
    // Without an answer the model step opens, which says what is wrong.
    return false;
  }
};

/** Setup, from where it was left. */
export default function SetupWizard() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  // Read at the first render: the model step cleans `?chatgpt` from the address.
  const [returnedFromChatGpt] = useState(() => searchParams.has('chatgpt'));

  const start = useQuery({
    queryKey: ['setup-start'],
    queryFn: async () => {
      const [profile, modelConnected] = await Promise.all([authClient.getProfile(), isModelConnected(queryClient)]);
      const saved = readProgress(profile?.preferences?.onboardingProgress);
      const step = getOnboardingResumeStep(saved?.lastCompletedStep ?? 0, modelConnected);
      return { saved, step: returnedFromChatGpt ? MODEL_STEP : step };
    },
    // Where setup starts is read once. What happens after that is the wizard's own.
    staleTime: Infinity,
    gcTime: 0,
  });

  if (start.data) return <SetupSteps startStep={start.data.step} saved={start.data.saved} />;

  return (
    <div className="flex min-h-screen items-center justify-center gap-3 bg-background px-6 text-sm text-muted-foreground">
      {start.error ? (
        <LoadError subject="your setup" error={start.error} onRetry={() => void start.refetch()} />
      ) : (
        <>
          <span className="ns-live-mark" aria-hidden />
          Opening your setup
        </>
      )}
    </div>
  );
}

function SetupSteps({ startStep, saved }: { startStep: number; saved: OnboardingProgress | null }) {
  const setup = useSetup(startStep, saved);
  const { data: organization } = useOrganizationQuery();
  const { step, form, updateForm, isBusy } = setup;

  const activeStep = STEPS.find(({ id }) => id === step) ?? STEPS[0];
  const isLastStep = step === AUTHORIZE_STEP;
  /* On the last step the button *is* the statement, so its label says exactly
     what pressing it means. */
  const primaryActionLabel = !isLastStep ? 'Continue' : isBusy ? 'Authorizing...' : 'I authorize';

  const renderStep = () => {
    switch (step) {
      case MODEL_STEP:
        return <StepModel />;
      case ORGANIZATION_STEP:
        return <Step1Organization data={form} updateData={updateForm} />;
      case WEBSITE_STEP:
        return (
          <Step2Target
            data={form}
            updateData={updateForm}
            token={setup.token}
            isVerified={setup.isVerified}
            isBusy={isBusy}
            isWaiting={setup.proof.isWaiting}
            message={setup.proof.message}
            onShowInstructions={() => void setup.showInstructions()}
            onVerify={() => void setup.verifyWebsite()}
          />
        );
      default:
        return (
          <Step3Authorize
            website={setup.website ?? ''}
            isVerified={setup.isVerified}
            organizationName={form.orgName.trim() || organization?.name || ''}
          />
        );
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-background font-sans text-foreground selection:bg-primary selection:text-primary-foreground">
      <div className="absolute inset-0 z-0">
        <div className="absolute inset-0 bg-grid-white/[0.02]" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
      </div>

      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="px-5 py-5 md:px-8">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4">
            <div className="text-sm text-muted-foreground" aria-hidden>
              {step} / {STEPS.length}
            </div>

            <div className="justify-self-center">
              <div role="img" className="flex items-center gap-1.5" aria-label={`Step ${step} of ${STEPS.length}`}>
                {STEPS.map(({ id }) => (
                  <span
                    key={id}
                    className={cn(
                      'block h-1 transition-all ',
                      id === step ? 'w-8 bg-primary' : 'w-1.5 bg-border',
                      id < step && 'bg-primary/40',
                    )}
                  />
                ))}
              </div>
            </div>

            <Button
              variant="ghost"
              onClick={() => void setup.setUpLater()}
              disabled={isBusy}
              className="h-auto justify-self-end border-0 px-0 py-0 text-sm text-muted-foreground hover:bg-transparent hover:text-foreground"
            >
              Set up later
            </Button>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-6 pb-16 pt-2 md:px-8 md:pb-20">
          <div className="w-full max-w-4xl">
            <AnimatePresence mode="wait">
              <motion.section
                key={step}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -18 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="mx-auto flex w-full max-w-2xl flex-col items-center text-center"
              >
                <CellIcon name={activeStep.icon} size={56} className="text-foreground/45" />
                <p className="mt-7 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                  {activeStep.label}
                </p>
                <h1 className="mt-4 text-3xl font-bold uppercase tracking-tight text-foreground md:text-5xl">
                  {activeStep.title}
                </h1>
                <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground md:text-base font-sans">
                  {activeStep.description}
                </p>

                <div className="mt-10 w-full">
                  {renderStep()}
                </div>

                <div className="mt-10 flex flex-col items-center gap-4">
                  <Button
                    variant="primary"
                    onClick={() => void setup.next()}
                    disabled={!setup.canGoOn}
                    className="h-11 min-w-[160px] font-mono text-[10px] font-bold uppercase tracking-widest"
                  >
                    {primaryActionLabel}
                    {isLastStep ? null : <ChevronRight className="ml-2 h-3.5 w-3.5" />}
                  </Button>

                  <Button
                    variant="ghost"
                    onClick={setup.back}
                    disabled={step === MODEL_STEP || isBusy}
                    className={cn(
                      'h-auto border-0 px-0 py-0 text-sm text-muted-foreground hover:bg-transparent hover:text-foreground',
                      step === MODEL_STEP && 'invisible',
                    )}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                    Back
                  </Button>
                </div>
              </motion.section>
            </AnimatePresence>
          </div>
        </main>
      </div>
    </div>
  );
}
