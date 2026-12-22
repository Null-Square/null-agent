import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TARGET_VERIFICATION_STATEMENT } from '@null-ai/contracts';

import { useVerifyTargetMutation } from '@/modules/security-ops/api';
import type { ScopeTarget } from '@/modules/security-ops/types';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import TargetVerificationModal from './TargetVerificationModal';

vi.mock('@/modules/security-ops/api', () => ({ useVerifyTargetMutation: vi.fn() }));

const { celebrated, toastSuccess } = vi.hoisted(() => ({ celebrated: [] as string[], toastSuccess: vi.fn() }));
vi.mock('@shared/services/toastService', () => ({ toastService: { success: toastSuccess } }));

/* The celebration is announced to the app, not rendered here. */
vi.mock('@/modules/scopes/model/verificationCelebration', () => ({
  celebrateTargetVerified: (domain: string) => celebrated.push(domain),
}));

const unverified = {
  id: 'target-1',
  scopeId: 'scope-1',
  type: 'domain',
  value: 'example.com',
  verified: false,
  verificationMethod: 'dns_txt',
  verificationToken: 'abc123',
  verifiedAt: null,
  proofDomain: null,
  proofCheckedAt: null,
  proofMissingSince: null,
} as ScopeTarget;

type Answer = { verified: boolean; message: string } | ApiError;

const open = (target: Partial<ScopeTarget> = {}, answer: Answer = { verified: true, message: 'Verified.' }) => {
  const mutate = vi.fn((_request: unknown, on: { onSuccess: (answer: Answer) => void; onError: (error: Answer) => void }) =>
    answer instanceof ApiError ? on.onError(answer) : on.onSuccess(answer));
  vi.mocked(useVerifyTargetMutation).mockReturnValue({ isPending: false, mutate } as never);
  const onClose = vi.fn();
  render(<TargetVerificationModal open target={{ ...unverified, ...target }} scopeId="scope-1" onClose={onClose} />);
  return { mutate, onClose, submit: () => fireEvent.click(screen.getByTestId('target-verify-submit')) };
};

const lookedFor = (mutate: ReturnType<typeof open>['mutate']) => mutate.mock.calls[0]?.[0];

describe('TargetVerificationModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    celebrated.length = 0;
  });

  it('shows one value to publish, as a DNS record or as a file', () => {
    const { mutate, submit } = open();

    expect(screen.getByRole('heading', { name: 'Verify example.com' })).toBeInTheDocument();
    expect(screen.getByText('_nullsquare-verify.example.com')).toBeInTheDocument();
    expect(screen.getByText('ns-verify=abc123')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/file/i, { selector: 'button, button *' }));
    expect(screen.getByText('https://example.com/.well-known/null-ai-verification.txt')).toBeInTheDocument();
    expect(screen.getByText('ns-verify=abc123')).toBeInTheDocument();

    submit();
    expect(lookedFor(mutate)).toEqual({ scopeId: 'scope-1', targetId: 'target-1', method: 'http_well_known' });
  });

  it('asks for a file on a single public address, which has no DNS of its own', () => {
    const { mutate, submit } = open({ type: 'cidr', value: '203.0.113.7/32', verificationMethod: 'http_well_known' });

    expect(screen.getByRole('heading', { name: 'Verify 203.0.113.7' })).toBeInTheDocument();
    expect(screen.getByText('http://203.0.113.7/.well-known/null-ai-verification.txt')).toBeInTheDocument();
    expect(screen.queryByText(/_nullsquare-verify/)).toBeNull();

    submit();
    expect(lookedFor(mutate)).toMatchObject({ method: 'http_well_known' });
  });

  /* The server keeps this sentence with the audit line of every verification,
     so it has to be on the screen when the button is pressed. */
  it('states what verifying confirms, without gating on a second step', () => {
    open();

    expect(screen.getByTestId('target-authorization-statement')).toHaveTextContent(TARGET_VERIFICATION_STATEMENT);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByTestId('target-verify-submit')).toBeEnabled();
  });

  it('hands the celebration to the app and closes', () => {
    const { onClose, submit } = open();
    submit();

    // The domain travels with it: the overlay names the target back.
    expect(celebrated).toEqual(['example.com']);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open and says why when the record is not there yet', () => {
    const { onClose, submit } = open({}, { verified: false, message: 'No TXT record found.' });
    submit();

    expect(screen.getByRole('alert')).toHaveTextContent('No TXT record found.');
    expect(celebrated).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open and says why when the server could not look', () => {
    const { submit } = open({}, new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'This scope is archived.'));
    submit();

    expect(screen.getByRole('alert')).toHaveTextContent('This scope is archived.');
  });

  describe('a target that is verified already', () => {
    const verified = { verified: true, verifiedAt: '2026-08-01T00:00:00.000Z' };

    it('can have its subdomains covered with a DNS record', () => {
      const { mutate, submit } = open({ ...verified, verificationMethod: 'http_well_known' });

      expect(screen.getByRole('heading', { name: 'Cover the subdomains of example.com' })).toBeInTheDocument();
      expect(screen.getByText('_nullsquare-verify.example.com')).toBeInTheDocument();
      expect(screen.queryByText(/null-ai-verification\.txt/)).toBeNull();

      submit();
      expect(lookedFor(mutate)).toMatchObject({ method: 'dns_txt' });
      expect(toastSuccess).toHaveBeenCalledWith('Subdomains covered', expect.stringContaining('example.com'));
      expect(celebrated).toEqual([]);
    });

    it('is checked where its proof was, when that has gone missing', () => {
      const { submit } = open({
        ...verified,
        value: 'api.example.com',
        proofDomain: 'example.com',
        proofMissingSince: '2026-08-01T12:00:00.000Z',
      });

      expect(screen.getByRole('heading', { name: 'Check example.com again' })).toBeInTheDocument();
      expect(screen.getByText('_nullsquare-verify.example.com')).toBeInTheDocument();
      expect(screen.getByText(/testing stops on .*15/i)).toBeInTheDocument();
      // Nothing new is claimed by looking again, so nothing new is stated.
      expect(screen.queryByTestId('target-authorization-statement')).toBeNull();

      submit();
      expect(toastSuccess).toHaveBeenCalledWith('The proof is back', expect.stringContaining('example.com'));
    });
  });
});
