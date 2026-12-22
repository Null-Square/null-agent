import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  cn,
  Input,
  Label,
  Modal,
  ModalContent,
  ModalFooter,
  NativeSelect,
  SegmentedControl,
  Textarea,
} from '@null-ai/design-tokens/ui';
import {
  useCreateAutomationMutation,
  useUpdateAutomationMutation,
  type Automation,
} from '@/modules/security-ops/api';
import { COMPLIANCE_FRAMEWORK_OPTIONS } from '@/modules/security-ops/complianceFrameworks';
import type {
  AutomationEventType,
  ComplianceFrameworkKey,
  ExecutionTarget,
  RunWorkflowDiscipline,
} from '@/modules/security-ops/types';
import { getModelEffortLabel, useAvailableModelsQuery } from '@/modules/sessions/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { toApiError } from '@shared/lib/apiError';
import { toastService } from '@shared/services/toastService';
import {
  DAY_NAMES,
  describeTrigger,
  EVENT_LABELS,
  isComplete,
  timezoneOptions,
  toDraft,
  toTriggerConfig,
  type Frequency,
  type TriggerDraft,
} from '../../lib/trigger';

interface AutomationFormModalProps {
  open: boolean;
  onClose: () => void;
  automation?: Automation | null;
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const FREQUENCIES: Record<Frequency, string> = {
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
  interval: 'Every few hours',
  custom: 'Cron pattern',
};

/** Each opening is a new form, so it always starts from the automation as it is now. */
export default function AutomationFormModal({ open, ...form }: AutomationFormModalProps) {
  return open ? <AutomationForm key={form.automation?.id} {...form} /> : null;
}

function AutomationForm({ onClose, automation }: Omit<AutomationFormModalProps, 'open'>) {
  const paths = useAppPaths();
  const { activeScopeId, scopes } = useScope();
  const createAutomation = useCreateAutomationMutation();
  const updateAutomation = useUpdateAutomationMutation();
  const { data: models = [] } = useAvailableModelsQuery();

  const scopeId = automation?.scopeId ?? activeScopeId ?? '';
  const scope = scopes.find((candidate) => candidate.id === scopeId);
  const frameworks = COMPLIANCE_FRAMEWORK_OPTIONS.filter(({ key }) => scope?.complianceFrameworks?.includes(key));

  const [name, setName] = useState(automation?.name ?? '');
  const [goal, setGoal] = useState(automation?.goal ?? '');
  const [discipline, setDiscipline] = useState<RunWorkflowDiscipline>(automation?.workflowDiscipline ?? 'pentest');
  const [chosenFramework, setChosenFramework] = useState(automation?.complianceFrameworkKey ?? null);
  const [modelCategory, setModelCategory] = useState(automation?.modelCategory ?? null);
  const [executionTarget, setExecutionTarget] = useState<ExecutionTarget>(automation?.executionTarget ?? 'cloud');
  const [savedTrigger] = useState(() => toDraft(automation?.triggerConfig));
  const [trigger, setTrigger] = useState(savedTrigger);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const framework = frameworks.find(({ key }) => key === chosenFramework)?.key ?? frameworks[0]?.key ?? null;
  const runnerName = scope?.attachedRunner?.name;
  const isCompliance = discipline === 'compliance';
  const canSubmit = Boolean(name.trim() && goal.trim() && (!isCompliance || framework) && isComplete(trigger));
  const isPending = createAutomation.isPending || updateAutomation.isPending;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isPending) return;
    setSubmitError(null);

    const settings = {
      name: name.trim(),
      goal: goal.trim(),
      modelCategory,
      workflowDiscipline: discipline,
      complianceFrameworkKey: isCompliance ? framework : null,
      executionTarget,
    };
    const triggerConfig = toTriggerConfig(trigger);
    const when = { triggerType: triggerConfig.type, triggerConfig };
    try {
      if (automation) {
        // The trigger is only sent when it was changed here: it can hold more than this form shows.
        await updateAutomation.mutateAsync({ id: automation.id, ...settings, ...(trigger === savedTrigger ? {} : when) });
        toastService.success('Automation saved');
      } else {
        await createAutomation.mutateAsync({ scopeId, ...settings, ...when, isActive: true });
        toastService.success('Automation created', describeTrigger(triggerConfig));
      }
      onClose();
    } catch (error) {
      const apiError = toApiError(error);
      setSubmitError(apiError.userMessage ?? apiError.message);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={automation ? 'Edit automation' : 'New automation'} size="md">
      <form onSubmit={(event) => void submit(event)}>
        <ModalContent>
          <Field label="Name">
            {(id) => (
              <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekly check" autoFocus />
            )}
          </Field>

          <Field label="Goal" hint={scope ? `Each time, it starts an assessment of ${scope.name} with this goal.` : undefined}>
            {(id) => (
              <Textarea
                id={id}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Look for new weaknesses, and check again whether the open risks are fixed."
              />
            )}
          </Field>

          <div>
            <GroupLabel>Kind</GroupLabel>
            <SegmentedControl<RunWorkflowDiscipline>
              tone="label"
              label="Kind"
              value={discipline}
              onChange={setDiscipline}
              options={[
                { value: 'pentest', label: 'Pentest' },
                { value: 'compliance', label: 'Compliance' },
              ]}
            />
            {isCompliance && !framework ? (
              <p className="mt-2 text-xs text-muted-foreground">
                This scope has no compliance framework yet.{' '}
                <Link to={paths.scopeDetail(scopeId)} className="text-foreground underline underline-offset-4">
                  Choose one on the scope page
                </Link>
                .
              </p>
            ) : null}
          </div>

          {isCompliance && framework ? (
            <Field label="Framework">
              {(id) => (
                <NativeSelect
                  id={id}
                  value={framework}
                  onChange={(e) => setChosenFramework(e.target.value as ComplianceFrameworkKey)}
                >
                  {frameworks.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                </NativeSelect>
              )}
            </Field>
          ) : null}

          <TriggerFields value={trigger} onChange={setTrigger} />

          {models.length > 1 ? (
            <Field label="Model effort">
              {(id) => (
                <NativeSelect id={id} value={modelCategory ?? ''} onChange={(e) => setModelCategory(e.target.value || null)}>
                  <option value="">Default</option>
                  {models.map((model) => <option key={model.id} value={model.id}>{getModelEffortLabel(model)}</option>)}
                </NativeSelect>
              )}
            </Field>
          ) : null}

          {runnerName || executionTarget === 'scope_runner' ? (
            <Field label="Runs from">
              {(id) => (
                <NativeSelect id={id} value={executionTarget} onChange={(e) => setExecutionTarget(e.target.value as ExecutionTarget)}>
                  <option value="cloud">This computer</option>
                  <option value="scope_runner">{runnerName ?? 'Private runner (none attached to this scope)'}</option>
                </NativeSelect>
              )}
            </Field>
          ) : null}

          {submitError ? (
            <p role="alert" className="border-l-2 border-l-destructive pl-4 text-sm text-destructive">{submitError}</p>
          ) : null}
        </ModalContent>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!canSubmit} loading={isPending}>
            {automation ? 'Save automation' : 'Create automation'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

function TriggerFields({ value, onChange }: { value: TriggerDraft; onChange: (next: TriggerDraft) => void }) {
  const set = (change: Partial<TriggerDraft>) => onChange({ ...value, ...change });
  const { kind, frequency, days } = value;
  const onTheClock = frequency !== 'interval';

  return (
    <>
      <div>
        <GroupLabel>Starts</GroupLabel>
        <SegmentedControl<TriggerDraft['kind']>
          tone="label"
          label="Starts"
          value={kind}
          onChange={(next) => set({ kind: next })}
          options={[
            { value: 'schedule', label: 'On a schedule' },
            { value: 'event', label: 'When something happens' },
          ]}
        />
      </div>

      {kind === 'event' ? (
        <Field label="When" hint="It never answers to an assessment that an automation like this one started.">
          {(id) => (
            <NativeSelect id={id} value={value.eventType} onChange={(e) => set({ eventType: e.target.value as AutomationEventType })}>
              {Object.entries(EVENT_LABELS).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
            </NativeSelect>
          )}
        </Field>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="How often">
            {(id) => (
              <NativeSelect id={id} value={frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
                {Object.entries(FREQUENCIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </NativeSelect>
            )}
          </Field>

          {frequency === 'interval' ? (
            <Field label="Hours between starts">
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={0}
                  step="any"
                  className="h-[46px]"
                  value={value.intervalHours || ''}
                  onChange={(e) => set({ intervalHours: Number(e.target.value) })}
                />
              )}
            </Field>
          ) : frequency === 'custom' ? (
            <Field label="Cron pattern" hint="Minute, hour, day of month, month, day of week">
              {(id) => <Input id={id} className="h-[46px]" value={value.cron} onChange={(e) => set({ cron: e.target.value })} />}
            </Field>
          ) : (
            <Field label="Time">
              {(id) => (
                <Input id={id} type="time" className="h-[46px]" value={value.time} onChange={(e) => set({ time: e.target.value })} />
              )}
            </Field>
          )}

          {frequency === 'weekly' ? (
            <div className="sm:col-span-2">
              <GroupLabel>Days</GroupLabel>
              <div role="group" aria-label="Days" className="flex gap-px border border-border bg-border">
                {WEEK.map((day) => {
                  const chosen = days.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-label={DAY_NAMES[day]}
                      aria-pressed={chosen}
                      onClick={() => set({ days: chosen ? days.filter((other) => other !== day) : [...days, day].sort() })}
                      className={cn(
                        'h-9 flex-1 text-xs font-semibold transition-colors',
                        chosen ? 'bg-foreground text-background' : 'bg-background text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {DAY_NAMES[day].slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {frequency === 'monthly' ? (
            <Field label="Day of the month" hint={value.dayOfMonth > 28 ? 'Months without this day are left out.' : undefined}>
              {(id) => (
                <NativeSelect id={id} value={value.dayOfMonth} onChange={(e) => set({ dayOfMonth: Number(e.target.value) })}>
                  {Array.from({ length: 31 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
                </NativeSelect>
              )}
            </Field>
          ) : null}

          {onTheClock ? (
            <Field label="Time zone">
              {(id) => (
                <NativeSelect id={id} value={value.timezone} onChange={(e) => set({ timezone: e.target.value })}>
                  {timezoneOptions(value.timezone).map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}
                </NativeSelect>
              )}
            </Field>
          ) : null}
        </div>
      )}
    </>
  );
}

/** The visible name of a group of buttons. The group carries the same name for assistive tech. */
function GroupLabel({ children }: { children: ReactNode }) {
  return <div aria-hidden className="mb-1.5 text-xs font-semibold text-muted-foreground">{children}</div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint ? <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
