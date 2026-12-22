import { StatusPill } from '@null-ai/design-tokens/ui';
import { SCOPE_AUTHORIZATION_STATEMENT } from '@null-ai/contracts';
import { scopeImpactLabel } from '@/modules/scopes/model/scopeDraft';

/**
 * The last step: one statement, one button.
 *
 * It states the terms and nothing else. Proving control of the domain is the
 * previous step's job and stays there, beside the website it is about. This
 * step is only the warranty that testing is permitted.
 *
 * The statement is a click, not a tick. A checkbox beside a Continue button is
 * a thing to clear on the way past; a button whose whole label is "I authorize"
 * is the decision itself. There is deliberately no decline button — Back is the
 * way out, and offering "No" invites a dead end the wizard has no answer for.
 */
export default function Step3Authorize({
  website,
  isVerified,
  organizationName,
}: {
  website: string;
  isVerified: boolean;
  organizationName: string;
}) {
  const terms = [
    { label: 'Organization', value: organizationName || '—' },
    { label: 'Website', value: website || '—' },
    // What every new scope starts with. The scope page can change it.
    { label: 'Impact limit', value: scopeImpactLabel('poc') },
    { label: 'Tested from', value: 'This computer' },
  ];

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8">
      {/* What the statement covers, in the words the scope page will use for
          it later. A warranty nobody can read the terms of is a click-through. */}
      <div className="border border-border/40 text-left">
        <div className="flex items-center justify-between gap-3 border-b border-border/40 px-6 py-4">
          <p className="text-sm text-primary">What you are authorizing</p>
          <StatusPill tone={isVerified ? 'success' : 'warning'} showDot={false}>
            {isVerified ? 'Verified' : 'Not verified yet'}
          </StatusPill>
        </div>
        <dl className="divide-y divide-border/30">
          {terms.map((term) => (
            <div key={term.label} className="flex items-baseline justify-between gap-6 px-6 py-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                {term.label}
              </dt>
              <dd className="min-w-0 truncate font-mono text-[13px] text-foreground">{term.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <p className="text-left text-[13px] leading-relaxed text-muted-foreground">
        {SCOPE_AUTHORIZATION_STATEMENT}
      </p>

      {/* Nothing starts by itself, so this says what has to happen before a
          test can run rather than implying the button below starts one. */}
      <p className="text-left text-[13px] leading-relaxed text-muted-foreground/80">
        {isVerified
          ? 'This website is verified. You can start the first assessment from Home.'
          : 'You can finish here and verify the website from the dashboard. Nothing is tested until then.'}
      </p>
    </div>
  );
}
