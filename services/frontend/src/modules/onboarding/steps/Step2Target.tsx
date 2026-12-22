import { CheckCircle } from 'lucide-react';
import { Button, Input } from '@null-ai/design-tokens/ui';

import {
  AuthorizationStatement,
  ProofInstructions,
  ProofMethodChoice,
} from '@/modules/scopes/ui/components/ProofInstructions';
import { readWebsite } from '../onboardingProgress';
import type { SetupFormData } from '../types';

interface Step2TargetProps {
  data: SetupFormData;
  updateData: (data: Partial<SetupFormData>) => void;
  /** What to publish. Null until the website is a target of a scope. */
  token: string | null;
  isVerified: boolean;
  isBusy: boolean;
  /** The proof was not there yet, and the wizard keeps looking. */
  isWaiting: boolean;
  /** What the last look found, or why it could not look. */
  message: string;
  onShowInstructions: () => void;
  onVerify: () => void;
}

/** The website, and showing control of it. The second part can wait: nothing is tested until it is done. */
export default function Step2Target({
  data,
  updateData,
  token,
  isVerified,
  isBusy,
  isWaiting,
  message,
  onShowInstructions,
  onVerify,
}: Step2TargetProps) {
  const { website, problem } = readWebsite(data.targetValue);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8">
      <div>
        <Input
          id="target-value"
          aria-label="Website"
          aria-describedby={problem ? 'target-value-problem' : undefined}
          value={data.targetValue}
          onChange={(event) => updateData({ targetValue: event.target.value })}
          placeholder="example.com"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          // Same frame as step one; mono because a hostname is real data.
          className="h-14 px-6 text-center text-base font-bold tracking-tight placeholder:text-muted-foreground/40 focus:border-primary focus-visible:ring-0"
        />
        {problem ? (
          <p id="target-value-problem" className="mt-3 text-sm text-muted-foreground">{problem}</p>
        ) : null}
      </div>

      {website && isVerified ? (
        <p role="status" className="flex items-center justify-center gap-3 text-sm text-foreground">
          <CheckCircle aria-hidden className="h-5 w-5 text-success" />
          <span><span className="font-mono">{website}</span> is verified.</span>
        </p>
      ) : null}

      {website && !isVerified && token ? (
        <div className="flex flex-col gap-6">
          <ProofMethodChoice
            value={data.domainVerificationMethod}
            onChange={(domainVerificationMethod) => updateData({ domainVerificationMethod })}
          />
          <ProofInstructions target={website} token={token} method={data.domainVerificationMethod} />
          <AuthorizationStatement />
          <div className="flex flex-col items-center gap-4">
            <Button variant="outline" onClick={onVerify} loading={isBusy}>Verify target</Button>
            <div role="status" className="space-y-2 text-sm text-muted-foreground">
              {message ? <p className="break-words">{message}</p> : null}
              {isWaiting ? (
                <p className="flex items-center justify-center gap-2.5 text-foreground">
                  <span className="ns-live-mark h-[7px] w-[7px] flex-none bg-primary" aria-hidden />
                  Looking again every few seconds
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {website && !isVerified && !token ? (
        <div className="flex flex-col items-center gap-4">
          <Button variant="outline" onClick={onShowInstructions} loading={isBusy}>Show how to verify it</Button>
          <p role="status" className="text-sm text-muted-foreground">
            {message || 'You can also continue and verify it later.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
