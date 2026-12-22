import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  WorkingOverlay,
  cn,
} from '@null-ai/design-tokens/ui';
import { useModelMissing } from '@modules/model/api';
import {
  useComplianceReadinessQuery,
  useCreateRunMutation,
  useRunsQuery,
  useStartCodeReviewMutation,
  useStartComplianceAssessmentMutation,
} from '@modules/security-ops/api';
import { COMPLIANCE_FRAMEWORK_SHORT_LABELS } from '@modules/security-ops/complianceFrameworks';
import { useNextStep } from '@modules/security-ops/hooks/useNextStep';
import { useScopeSignals } from '@modules/security-ops/hooks/useScopeSignals';
import { announceStart } from '@modules/security-ops/lib/announceStart';
import { codeSourceName, describeCodeSource } from '@modules/security-ops/lib/codeSource';
import type { ComplianceFrameworkKey, Run, StartWarning } from '@modules/security-ops/types';
import { getModelEffortLabel, useAvailableModelsQuery } from '@modules/sessions/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { describeError } from '@shared/lib/apiError';
import { toastService } from '@shared/services/toastService';
import { ObjectiveField } from './ObjectiveField';
import { recommendLaunch } from './recommendLaunch';
import { WaveBackground } from './WaveBackground';

type Mode = 'pentest' | 'compliance' | 'code_review';

interface ModeWords {
  label: string;
  /** What it does, in the head of the panel. */
  does: string;
  start: string;
  started: string;
  failed: string;
  /** Shown while the server prepares it. */
  preparing: string;
  /* They name the KIND of work in flight, never a step number and never a completion: it is one
     request, so the browser cannot see any of this finish. */
  captions: string[];
  active: string;
  frame: string;
}

const MODES: Record<Mode, ModeWords> = {
  pentest: {
    label: 'Pentest',
    does: 'Tests the targets of this scope',
    start: 'Start the assessment',
    started: 'Assessment started',
    failed: 'Could not start the assessment',
    preparing: 'Preparing your assessment',
    captions: ['Creating an isolated container', 'Reading the scope', 'Preparing the model', 'Starting the agent'],
    active: 'bg-primary text-primary-foreground',
    frame: 'border-border/60 focus-within:ring-primary/40',
  },
  compliance: {
    label: 'Compliance',
    does: 'Checks the controls of a framework',
    start: 'Start the check',
    started: 'Compliance assessment started',
    failed: 'Could not start the compliance assessment',
    preparing: 'Preparing your compliance assessment',
    captions: ['Creating an isolated container', 'Loading the framework controls', 'Preparing the model', 'Starting the readiness agent'],
    active: 'bg-success text-background',
    frame: 'border-success/35 focus-within:ring-success/35',
  },
  code_review: {
    label: 'Code review',
    does: 'Reads one commit of your code',
    start: 'Start the review',
    started: 'Code review started',
    failed: 'Could not start the code review',
    preparing: 'Preparing your code review',
    captions: ['Creating an isolated container', 'Fetching the repository', 'Preparing the model', 'Starting the review agent'],
    active: 'bg-primary text-primary-foreground',
    frame: 'border-primary/35 focus-within:ring-primary/35',
  },
};

/** What the middle of the panel says, and the one thing to press there. */
interface Offer {
  title: string;
  text: ReactNode;
  /** Something to do elsewhere first, or a run to watch. Without it the button starts the assessment. */
  goTo?: { label: string; path: string };
  /** The start is shown, and cannot be pressed yet. The text says why. */
  isWaiting?: boolean;
}

const countOf = (count: number, thing: string): string => `${count} ${thing}${count === 1 ? '' : 's'}`;

const MONO_LABEL = 'text-[11px] font-mono uppercase text-muted-foreground';

/** Every assessment begins with a plan. It goes on by itself, or once the person has approved the plan. */
const PLAN_KEY = 'null-ai.plan';
type PlanChoice = 'goes_on' | 'waits';
const PLAN_CHOICES: Array<{ value: PlanChoice; label: string }> = [
  { value: 'goes_on', label: 'Starts by itself' },
  { value: 'waits', label: 'Waits for my approval' },
];

const isActive = ({ status }: Run): boolean => status === 'running' || status === 'queued';

const startOf = ({ startedAt, createdAt }: Run): number => Date.parse(startedAt ?? createdAt ?? '') || 0;

/** The newest assessment of this kind that is still going on. A second one waits for it. */
const currentRunOf = (runs: Run[] | undefined, mode: Mode): Run | null =>
  (runs ?? [])
    .filter((run) => isActive(run) && (run.workflowDiscipline ?? 'pentest') === mode)
    .sort((left, right) => startOf(right) - startOf(left))[0] ?? null;

/** A choice in the foot of the panel: its name, then its value, which opens the list. */
function FootSelect<T extends string>({ label, value, options, onChange, disabled, testId }: {
  label: string;
  value: T | undefined;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className={MONO_LABEL}>{label}</span>
      <Select value={value ?? ''} onValueChange={(next) => onChange(next as T)} disabled={disabled}>
        <SelectTrigger
          aria-label={label}
          data-testid={testId}
          className="h-auto min-h-0 w-auto rounded-none border-0 bg-transparent px-0 py-0 text-sm font-medium text-foreground/80 shadow-none outline-none transition-colors hover:text-foreground focus:ring-0 focus:ring-offset-0"
        >
          <span className="truncate">{options.find((option) => option.value === value)?.label ?? 'Choose'}</span>
        </SelectTrigger>
        <SelectContent className="z-[120] rounded-none border border-border bg-background p-1 text-foreground">
          <SelectGroup>
            <SelectLabel className="px-3 pb-1 pt-2 text-sm font-normal text-muted-foreground">{label}</SelectLabel>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} className="rounded-none py-2 pl-8 pr-3 text-left text-sm outline-none">
                <span className="truncate font-medium">{option.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

/** Home: where a pentest, a compliance check or a code review starts. Its button is always the next thing to do. */
export default function HomePage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const [params] = useSearchParams();
  const { isLoading: areScopesLoading } = useScope();
  const {
    scope,
    verifiedTargetCount,
    targetVerificationMessage,
    targetVerificationState,
    assetsCount,
    openRisksCount,
    resolvedRisksCount,
    criticalCount,
    highCount,
    loadingSignals,
  } = useScopeSignals();
  const nextStep = useNextStep();
  const isModelMissing = useModelMissing();

  const [mode, setMode] = useState<Mode>('pentest');
  const [objective, setObjective] = useState('');
  const [writesObjective, setWritesObjective] = useState(false);
  const [chosenFramework, setChosenFramework] = useState<ComplianceFrameworkKey>('soc2');
  const [chosenEffort, setChosenEffort] = useState<string>();
  const [planChoice, setPlanChoice] = useState<PlanChoice>(() =>
    window.localStorage.getItem(PLAN_KEY) === 'waits' ? 'waits' : 'goes_on');
  const words = MODES[mode];

  const createRun = useCreateRunMutation();
  const startCompliance = useStartComplianceAssessmentMutation();
  const startCodeReview = useStartCodeReviewMutation();
  const isStarting = { pentest: createRun, compliance: startCompliance, code_review: startCodeReview }[mode].isPending;

  const { data: runs } = useRunsQuery(scope ? { scopeId: scope.id } : undefined, { enabled: scope !== null });
  const { data: models = [] } = useAvailableModelsQuery();
  const { data: readiness } = useComplianceReadinessQuery(scope?.id, {
    enabled: mode === 'compliance' && scope !== null,
  });

  const effort = models.find(({ id }) => id === chosenEffort) ?? models.find(({ isDefault }) => isDefault) ?? models[0];
  const frameworks = useMemo(
    () =>
      (readiness?.frameworks ?? [])
        .filter(({ selected, supported }) => selected && supported)
        .map(({ key, label, controls }) => ({
          value: key,
          label: COMPLIANCE_FRAMEWORK_SHORT_LABELS[key] ?? label,
          monitored: controls.filter((control) => control.monitoring.state === 'monitored').length,
        })),
    [readiness?.frameworks],
  );
  const framework = frameworks.find(({ value }) => value === chosenFramework) ?? frameworks[0] ?? null;
  const currentRun = currentRunOf(runs, mode);
  const recommendation = recommendLaunch({
    scopeName: scope?.name ?? '',
    assetsCount,
    hasRisks: openRisksCount + resolvedRisksCount > 0,
  });

  // An objective can come with the address. It is filled in, never started.
  const givenObjective = params.get('prompt')?.trim() ?? '';
  useEffect(() => {
    if (!givenObjective) return;
    setObjective(givenObjective);
    setWritesObjective(true);
  }, [givenObjective]);

  /** What stands before every start, whatever its kind. */
  const firstStep = (): Offer | null => {
    if (!scope) {
      return {
        title: 'Say what may be tested',
        text: 'Assessments start from a scope: the websites and networks they may touch.',
        ...(areScopesLoading ? { isWaiting: true } : { goTo: { label: nextStep.label, path: nextStep.to } }),
      };
    }
    if (targetVerificationMessage) {
      return {
        title: targetVerificationState === 'missing' ? 'Add a target first' : 'Verify a target first',
        text: targetVerificationMessage,
        goTo: { label: nextStep.label, path: nextStep.to },
      };
    }
    if (isModelMissing) {
      return {
        title: 'Connect a model first',
        text: 'The agent thinks with a model of your choice. Sign in with your ChatGPT plan, or add an API key.',
        goTo: { label: 'Connect a model', path: paths.modelSettings },
      };
    }
    return null;
  };

  const offerOf = (): Offer => {
    if (currentRun) {
      return {
        title: 'An assessment is running',
        text: 'Follow it in the workbench. The next one can start when it is done.',
        goTo: { label: 'Open the workbench', path: paths.runWorkbench(currentRun.id) },
      };
    }
    const first = firstStep();
    if (first) return first;
    const toScope = (label: string) => ({ label, path: paths.scopeDetail(scope!.id) });

    if (mode === 'code_review') {
      const source = scope?.codeSource;
      const about = 'Review your code';
      if (!source) {
        return { title: about, text: 'Add the code to this scope first: a folder on this computer, or a git address.', goTo: toScope('Add the code') };
      }
      if (source.status === 'failed') {
        return { title: about, text: source.error ?? `${codeSourceName(source)} could not be read.`, goTo: toScope('Check the code source') };
      }
      return source.status === 'cloning'
        ? { title: about, text: `${codeSourceName(source)} is still being cloned. The review can start once it is ready.`, isWaiting: true }
        : { title: about, text: `${describeCodeSource(source)}. The agent reads this commit and nothing else.` };
    }

    if (mode === 'compliance') {
      if (!readiness) return { title: 'Check compliance readiness', text: 'Reading the frameworks of this scope.', isWaiting: true };
      if (!framework) {
        return { title: 'Check compliance readiness', text: 'Choose a framework for this scope first.', goTo: toScope('Choose a framework') };
      }
      return framework.monitored > 0
        ? {
            title: `Check ${framework.label} readiness`,
            text: `Null AI goes through ${countOf(framework.monitored, 'monitored control')} and records on the compliance page what holds, what does not and why.`,
          }
        : { title: `Check ${framework.label} readiness`, text: `No monitored ${framework.label} controls are available for this scope.`, isWaiting: true };
    }

    return { title: recommendation.title, text: recommendation.description };
  };

  const offer = offerOf();
  const canStart = !offer.goTo && !offer.isWaiting && !isStarting;
  const canWrite = mode === 'pentest' && canStart;
  const isWriting = canWrite && writesObjective;

  const choosePlan = (choice: PlanChoice) => {
    setPlanChoice(choice);
    window.localStorage.setItem(PLAN_KEY, choice);
  };

  const send = (scopeId: string): Promise<{ run: { id: string }; warnings?: StartWarning[] }> => {
    const common = { scopeId, modelCategory: effort?.id, approvePlan: planChoice === 'waits' };
    if (mode === 'code_review') return startCodeReview.mutateAsync(common);
    if (mode === 'compliance') {
      return startCompliance.mutateAsync({
        ...common,
        framework: framework!.value,
        title: `${framework!.label} Readiness Assessment`,
      });
    }
    return createRun.mutateAsync({
      ...common,
      goal: isWriting ? objective.trim() : recommendation.goal,
      trigger: 'manual',
    });
  };

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (!scope || !canStart || (isWriting && !objective.trim())) return;
    try {
      const { run, warnings } = await send(scope.id);
      announceStart(words.started, warnings);
      navigate(paths.runDetail(run.id));
    } catch (error) {
      toastService.error(words.failed, describeError(error));
    }
  };

  const foot = [
    models.length > 1 && !offer.goTo ? (
      <FootSelect
        key="effort"
        label="Model effort"
        testId="chat-hero-model-select"
        value={effort?.id}
        options={models.map((model) => ({ value: model.id, label: getModelEffortLabel(model) }))}
        onChange={setChosenEffort}
        disabled={isStarting}
      />
    ) : null,
    mode === 'compliance' && frameworks.length > 1 ? (
      <FootSelect
        key="framework"
        label="Framework"
        value={framework?.value}
        options={frameworks}
        onChange={setChosenFramework}
        disabled={isStarting}
      />
    ) : null,
    offer.goTo ? null : (
      <FootSelect
        key="plan"
        label="Plan"
        value={planChoice}
        options={PLAN_CHOICES}
        onChange={choosePlan}
        disabled={isStarting}
      />
    ),
  ].filter(Boolean);

  return (
    <>
      {/* Takes the screen while the launch is in flight. The button underneath
          used to answer the whole wait with a 7px flickering square, so a slow
          provision read as a dead page. */}
      <WorkingOverlay open={isStarting} title={words.preparing} captions={words.captions} />
      <section aria-label="Start an assessment" className="relative h-[100svh] w-full overflow-hidden bg-background">
        <WaveBackground />

        {/* The bars answer to the pointer wherever this layer is empty. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center overflow-y-auto overflow-x-hidden px-5 py-[clamp(16px,3vh,32px)]">
          <div className="pointer-events-auto my-auto w-full max-w-[920px] text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl md:text-4xl lg:text-5xl">Null AI</h1>
            <p className="mx-auto mt-3 max-w-[720px] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              Test what you own, check it against a framework, or review its code.
            </p>

            <form
              onSubmit={(event) => void start(event)}
              className={cn(
                'mx-auto mt-5 w-full max-w-[840px] border bg-background/85 transition-[border-color,box-shadow] duration-300 focus-within:ring-1 sm:mt-6',
                words.frame,
              )}
            >
              <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="inline-flex w-fit items-center border border-border/60 bg-foreground/[0.03] p-1">
                  {(Object.keys(MODES) as Mode[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={mode === key}
                      onClick={() => setMode(key)}
                      className={cn(
                        'px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors sm:px-3 sm:tracking-[0.22em]',
                        mode === key ? MODES[key].active : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {MODES[key].label}
                    </button>
                  ))}
                </div>
                <div className={cn(MONO_LABEL, 'text-left tracking-[0.12em] sm:text-right sm:tracking-[0.22em]')}>{words.does}</div>
              </div>

              {isWriting ? (
                <ObjectiveField value={objective} onChange={setObjective} />
              ) : (
                <div className="mx-auto max-w-[600px] px-5 py-7 sm:py-9" data-testid="agent-recommendation-launcher">
                  <h2 className="text-xl font-semibold text-foreground sm:text-2xl">{offer.title}</h2>
                  <p className="mx-auto mt-3 max-w-[560px] text-balance text-sm leading-6 text-muted-foreground">{offer.text}</p>
                  <button
                    type={offer.goTo ? 'button' : 'submit'}
                    disabled={!offer.goTo && !canStart}
                    data-testid="chat-hero-submit"
                    onClick={offer.goTo ? () => navigate(offer.goTo!.path) : undefined}
                    className={cn(
                      'mt-6 inline-flex min-h-11 min-w-[148px] items-center justify-center px-7 text-sm font-black uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50',
                      words.active,
                    )}
                  >
                    {offer.goTo?.label ?? words.start}
                  </button>
                </div>
              )}

              {canWrite || foot.length > 0 ? (
                <div className="flex flex-col gap-3 border-t border-border/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">{foot}</div>
                  {canWrite ? (
                    <div className="flex items-center gap-3 self-end sm:self-auto">
                      <button
                        type="button"
                        className={cn(MONO_LABEL, 'transition-colors hover:text-foreground')}
                        onClick={() => setWritesObjective(!writesObjective)}
                      >
                        {isWriting ? 'Use the recommendation' : 'Write your own objective'}
                      </button>
                      {isWriting ? (
                        <button
                          type="submit"
                          disabled={!objective.trim()}
                          aria-label="Start this assessment"
                          title="Start this assessment"
                          data-testid="chat-hero-submit"
                          className="inline-flex h-11 w-11 items-center justify-center bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ArrowUpRight className="h-5 w-5" aria-hidden />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </form>

            {scope && !loadingSignals && assetsCount + openRisksCount > 0 ? (
              <div className="mx-auto mt-4 flex w-full max-w-[840px] flex-wrap items-center justify-between gap-x-6 gap-y-2 border border-border/60 bg-background/85 px-4 py-3 text-left text-sm">
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">{scope.name}</span>
                  {': '}
                  {countOf(verifiedTargetCount, 'verified target')}, {countOf(assetsCount, 'asset')}, {countOf(openRisksCount, 'open risk')}
                </p>
                {openRisksCount > 0 ? (
                  <Link to={paths.risksList} className="font-medium text-primary underline-offset-4 hover:underline">
                    {criticalCount + highCount > 0 ? 'Look at the most serious ones' : 'Look at them'}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}
