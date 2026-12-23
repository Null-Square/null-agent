import type { StatusTone } from '@null-ai/design-tokens/ui';
import {
  networkTargetKind,
  PROOF_GRACE_DAYS,
  proofCoversSubdomains,
  singleAddressOf,
  type TargetProofMethod,
} from '@null-ai/contracts';

import type { ScopeTarget } from '@/modules/security-ops/types';
import { formatDay } from '@shared/lib/formatDay';

export interface TargetState {
  label: string;
  tone: StatusTone;
  /** What the target covers, or what stands in the way. */
  detail: string;
  /** The step that brings it further, and the proof that step looks for. */
  next: { label: string; method: TargetProofMethod } | null;
}

/** A target as people write it: one address is stored as a range of one. */
export const targetName = (target: Pick<ScopeTarget, 'value'>): string =>
  singleAddressOf(target.value) ?? target.value;

/** The day testing stops when a proof that went missing does not come back. */
export const testingStopsOn = (proofMissingSince: string): string =>
  formatDay(Date.parse(proofMissingSince) + PROOF_GRACE_DAYS * 24 * 60 * 60 * 1000);

const coverageOf = (target: ScopeTarget): string => {
  if (target.type === 'cidr') {
    return networkTargetKind(target.value) === 'private'
      ? 'On your network, named in NULL_AI_PRIVATE_NETWORKS'
      : 'Public address';
  }
  if (target.proofDomain) return `Through the DNS record of ${target.proofDomain}`;
  if (proofCoversSubdomains(target.verificationMethod)) return 'With every subdomain';
  return target.verificationMethod === 'lab' ? 'Practice target' : 'This host only, not its subdomains';
};

/** Where a target stands. `others` are the targets beside it: a domain above it can prove it too. */
export const targetStateOf = (
  target: ScopeTarget,
  others: ReadonlyArray<Pick<ScopeTarget, 'type' | 'value'>> = [],
): TargetState => {
  const ownMethod: TargetProofMethod =
    target.type === 'cidr' || target.verificationMethod === 'http_well_known' ? 'http_well_known' : 'dns_txt';

  if (!target.verified) {
    const network = target.type === 'cidr' ? networkTargetKind(target.value) : null;
    if (network === 'private') {
      return {
        label: 'Not reachable',
        tone: 'warning',
        detail: 'Name it in NULL_AI_PRIVATE_NETWORKS in the .env file, then add it again',
        next: null,
      };
    }
    if (target.type === 'cidr' && network !== 'address') {
      return {
        label: 'Cannot be verified',
        tone: 'warning',
        detail: 'Add its addresses one by one, or the domains that point to them',
        next: null,
      };
    }
    const above = others.find((other) => other.type === 'domain' && target.value.endsWith(`.${other.value}`));
    return {
      label: 'Not verified',
      tone: 'warning',
      detail: above ? `Or verify ${above.value} by DNS, which covers it` : 'Not tested until you verify it',
      next: { label: 'Verify', method: ownMethod },
    };
  }

  const isPractice = target.verificationMethod === 'lab';
  if (target.proofMissingSince) {
    return {
      label: 'Proof missing',
      tone: 'warning',
      detail: `Testing stops on ${testingStopsOn(target.proofMissingSince)}`,
      next: isPractice ? null : { label: 'Check again', method: ownMethod },
    };
  }

  const oneHostOnly =
    target.type === 'domain' && !isPractice && !proofCoversSubdomains(target.verificationMethod);
  return {
    label: 'Verified',
    tone: 'success',
    detail: coverageOf(target),
    next: oneHostOnly ? { label: 'Cover subdomains', method: 'dns_txt' } : null,
  };
};
