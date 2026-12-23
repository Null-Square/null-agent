import { useState } from 'react';
import { Button, ListNotice, Textarea } from '@null-ai/design-tokens/ui';
import {
  useApproveRunMutation,
  useRejectRunMutation,
  useRequestPlanFeedbackMutation,
} from '@/modules/security-ops/api';
import { confirmAction } from '@shared/services/confirmAction';
import { toastService } from '@shared/services/toastService';
import { Field } from '@shared/ui/FormField';

/** An assessment that has a plan waits here for the person who decides about it. */
export function PlanDecision({ runId, onReadPlan }: { runId: string; onReadPlan?: () => void }) {
  const approve = useApproveRunMutation();
  const discard = useRejectRunMutation();
  const requestChanges = useRequestPlanFeedbackMutation();
  const isDeciding = approve.isPending || discard.isPending || requestChanges.isPending;
  /** What should be different, while it is being written. */
  const [changes, setChanges] = useState<string | null>(null);

  const askAndDiscard = async () => {
    const isSure = await confirmAction({
      title: 'Discard this assessment?',
      description: 'It ends here, before anything is tested. The plan stays in your list of assessments.',
      confirmLabel: 'Discard assessment',
      variant: 'danger',
    });
    if (isSure) discard.mutate(runId, { onSuccess: () => toastService.success('Assessment discarded') });
  };

  const sendChanges = () => {
    const feedback = changes?.trim();
    if (!feedback) return;
    requestChanges.mutate(
      { runId, feedback },
      {
        onSuccess: () => {
          setChanges(null);
          toastService.success('The plan is being changed');
        },
      },
    );
  };

  return (
    <div>
      <ListNotice
        title="The plan is ready for you"
        description={
          <>
            The assessment starts when you approve it.
            {onReadPlan ? (
              <>
                {' '}
                <button type="button" onClick={onReadPlan} className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground/60">
                  Read the plan
                </button>
              </>
            ) : null}
          </>
        }
        action={
          <>
            <Button
              loading={approve.isPending}
              disabled={isDeciding}
              onClick={() => approve.mutate(runId, { onSuccess: () => toastService.success('Plan approved') })}
            >
              Approve plan
            </Button>
            <Button
              variant="outline"
              disabled={isDeciding}
              aria-expanded={changes !== null}
              onClick={() => setChanges((current) => (current === null ? '' : null))}
            >
              Ask for changes
            </Button>
            <Button variant="ghost" disabled={isDeciding} onClick={() => void askAndDiscard()}>
              Discard
            </Button>
          </>
        }
      />
      {changes !== null ? (
        <form
          className="mt-5 max-w-2xl"
          onSubmit={(event) => {
            event.preventDefault();
            sendChanges();
          }}
        >
          <Field label="What should be different?">
            {(id) => (
              <Textarea
                id={id}
                autoFocus
                rows={4}
                value={changes}
                disabled={isDeciding}
                onChange={(event) => setChanges(event.target.value)}
                placeholder="For example: leave out the payment pages, and test the login first."
              />
            )}
          </Field>
          <div className="mt-4 flex gap-3">
            <Button type="submit" variant="outline" loading={requestChanges.isPending} disabled={!changes.trim() || isDeciding}>
              Send
            </Button>
            <Button type="button" variant="ghost" disabled={isDeciding} onClick={() => setChanges(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
