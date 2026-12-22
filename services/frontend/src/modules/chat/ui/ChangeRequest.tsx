import { useState } from 'react';
import { Button } from '@null-ai/design-tokens/ui';
import type { ApprovalRequest } from '@/types/chat';
import { describeError } from '@shared/lib/apiError';

/** What the assistant can change, in the words the rest of the app uses. */
const CHANGES: Record<string, { title: string; fields: Record<string, string> }> = {
  update_organization_context: {
    title: 'Change your organization',
    fields: { name: 'Name', operationalContext: 'Description' },
  },
  update_scope_brief: {
    title: 'Change this scope',
    fields: {
      name: 'Name',
      mission: 'Goals and rules',
      impactTolerance: 'How far tests may go',
      complianceFrameworks: 'Compliance frameworks',
    },
  },
  add_scope_target: {
    title: 'Add a target to this scope',
    fields: { value: 'Target', type: 'Kind', verificationMethod: 'Proof' },
  },
  create_scope_automation: {
    title: 'Create an automation',
    fields: {
      name: 'Name',
      description: 'Description',
      goal: 'Goal of each assessment',
      triggerType: 'Starts',
      triggerConfig: 'When',
      executionTarget: 'Runs on',
      modelCategory: 'Model',
      isActive: 'Active from the start',
    },
  },
};

const VALUES: Record<string, string> = {
  non_destructive: 'Observation only',
  poc: 'Proof only: an issue is confirmed, without real impact',
  full: 'Full exploitation',
  domain: 'Domain',
  cidr: 'IP address or network',
  dns_txt: 'DNS record',
  http_well_known: 'File on the web server',
  scheduled: 'On a schedule',
  continuous: 'At a fixed interval',
  event: 'When something happens',
  cloud: 'This computer',
  scope_runner: 'The private runner of the scope',
};

const asWords = (key: string): string => {
  const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const asText = (value: unknown): string => {
  if (value === null || value === '') return 'Nothing (it is cleared)';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return VALUES[value] ?? value;
  if (Array.isArray(value)) return value.length > 0 ? value.map(asText).join(', ') : 'None';
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([key, part]) => `${asWords(key)}: ${asText(part)}`).join('\n');
  }
  return String(value);
};

/** A change the assistant would like to make. Nothing happens before the answer. */
export function ChangeRequest({ asker = 'assistant', request, onApprove, onDeny }: {
  asker?: 'assistant' | 'agent';
  request: ApprovalRequest;
  onApprove: (actionId: string) => Promise<void>;
  onDeny: (actionId: string) => Promise<void>;
}) {
  const [answer, setAnswer] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const change = CHANGES[request.tool] ?? { title: asWords(request.tool), fields: {} };
  const values = Object.entries(request.args ?? {}).filter(([, value]) => value !== undefined);

  const reply = async (next: 'approve' | 'deny') => {
    setAnswer(next);
    setError(null);
    try {
      await (next === 'approve' ? onApprove : onDeny)(request.actionId);
    } catch (failure) {
      setError(describeError(failure));
      setAnswer(null);
    }
  };

  return (
    <section aria-label={`The ${asker} asks for your approval`} className="border border-border border-l-2 border-l-primary">
      <div className="px-5 pt-4">
        <p className="text-[13px] text-muted-foreground">The {asker} asks for your approval</p>
        <h2 className="mt-1 text-[15px] font-semibold text-foreground">{change.title}</h2>
      </div>
      {values.length > 0 ? (
        <dl className="custom-scrollbar mt-3 max-h-56 overflow-y-auto border-t border-border/60 px-5">
          {values.map(([key, value]) => (
            <div key={key} className="grid gap-x-6 border-b border-border/60 py-2.5 text-[13.5px] last:border-b-0 sm:grid-cols-[180px_minmax(0,1fr)]">
              <dt className="text-muted-foreground">{change.fields[key] ?? asWords(key)}</dt>
              <dd className="whitespace-pre-wrap break-words text-foreground">{asText(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/60 px-5 py-3">
        {error ? <p role="alert" className="mr-auto text-[13px] text-destructive">{error}</p> : null}
        <Button variant="outline" size="sm" loading={answer === 'deny'} disabled={answer !== null} onClick={() => void reply('deny')}>
          Deny
        </Button>
        <Button size="sm" loading={answer === 'approve'} disabled={answer !== null} onClick={() => void reply('approve')}>
          Approve
        </Button>
      </div>
    </section>
  );
}
