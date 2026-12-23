import {
  buildTargetVerificationInstructions,
  singleAddressOf,
  TARGET_VERIFICATION_STATEMENT,
  type TargetProofMethod,
} from '@null-ai/contracts';
import { SegmentedControl } from '@null-ai/design-tokens/ui';

import { CopyRow } from '@shared/ui/CopyRow';

const PROOF_CHOICES: ReadonlyArray<{ value: TargetProofMethod; label: string }> = [
  { value: 'dns_txt', label: 'DNS record' },
  { value: 'http_well_known', label: 'File on the site' },
];

export function ProofMethodChoice({ value, onChange }: {
  value: TargetProofMethod;
  onChange: (method: TargetProofMethod) => void;
}) {
  return <SegmentedControl tone="label" label="How to verify" options={PROOF_CHOICES} value={value} onChange={onChange} />;
}

/**
 * What to publish, and where, to show control of a target. The server looks for exactly this: both
 * sides build it from `@null-ai/contracts`.
 */
export function ProofInstructions({ target, token, method }: {
  target: string;
  token: string;
  method: TargetProofMethod;
}) {
  const { dnsHost, expectedValue, httpUrl } = buildTargetVerificationInstructions(target, token);
  const address = singleAddressOf(target);
  const byRecord = method === 'dns_txt';

  return (
    <div className="text-left">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {byRecord
          ? `Add this TXT record where the DNS of ${target} is managed. It covers ${target} and every name under it.`
          : address
            ? `Let ${address} itself serve this file, over plain HTTP on port 80.`
            : `Let the site serve this file. It covers ${target} only. To cover its subdomains too, use the DNS record.`}
      </p>
      <div className="mt-4 border-t border-border">
        <CopyRow label={byRecord ? 'Name of the TXT record' : 'Address of the file'} value={byRecord ? dnsHost : httpUrl} />
        <CopyRow label={byRecord ? 'Value' : 'Content'} value={expectedValue} />
      </div>
      {byRecord ? (
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Some providers add the domain to the name by themselves. Leave it out there. A new record can take a few
          minutes to appear.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Publishing the token shows control of the target, not the right to have it tested. Only the person
 * who presses "Verify" knows that, so these words stand beside that button, and the audit log keeps them.
 */
export function AuthorizationStatement() {
  return (
    <p
      data-testid="target-authorization-statement"
      className="border-l-2 border-primary/50 pl-4 text-left text-sm leading-relaxed text-foreground"
    >
      {TARGET_VERIFICATION_STATEMENT}
    </p>
  );
}
