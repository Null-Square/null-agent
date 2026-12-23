import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TARGET_VERIFICATION_STATEMENT, buildTargetVerificationInstructions } from '@null-ai/contracts';
import Step2Target from './Step2Target';

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const published = buildTargetVerificationInstructions('example.com', TOKEN);

const renderStep = (props: Partial<ComponentProps<typeof Step2Target>> = {}) => {
  const actions = { updateData: vi.fn(), onShowInstructions: vi.fn(), onVerify: vi.fn() };
  render(
    <Step2Target
      data={{ orgName: 'Acme', targetValue: 'example.com', domainVerificationMethod: 'dns_txt' }}
      token={null}
      isVerified={false}
      isBusy={false}
      isWaiting={false}
      message=""
      {...actions}
      {...props}
    />,
  );
  return actions;
};

const website = (targetValue: string) => ({
  orgName: 'Acme',
  targetValue,
  domainVerificationMethod: 'dns_txt' as const,
});

describe('Step2Target', () => {
  it('asks for nothing but the website until there is one', () => {
    renderStep({ data: website('') });

    expect(screen.getByLabelText('Website')).toHaveValue('');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says what is wrong with something that is not a website', () => {
    renderStep({ data: website('10.0.0.0/8') });

    expect(screen.getByLabelText('Website')).toHaveAccessibleDescription(/start with a website/i);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers the instructions, and to do it later', () => {
    const { onShowInstructions } = renderStep();

    expect(screen.getByText('You can also continue and verify it later.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show how to verify it' }));
    expect(onShowInstructions).toHaveBeenCalledTimes(1);
  });

  it('shows the exact DNS record the server looks for', () => {
    renderStep({ token: TOKEN });

    expect(published.dnsHost).toBe('_nullsquare-verify.example.com');
    expect(screen.getByText(published.dnsHost)).toBeInTheDocument();
    expect(screen.getByText(published.expectedValue)).toBeInTheDocument();
  });

  it('shows the exact file the server looks for', () => {
    renderStep({
      token: TOKEN,
      data: { ...website('example.com'), domainVerificationMethod: 'http_well_known' },
    });

    expect(published.httpUrl).toBe('https://example.com/.well-known/null-ai-verification.txt');
    expect(screen.getByText(published.httpUrl)).toBeInTheDocument();
    expect(screen.getByText(published.expectedValue)).toBeInTheDocument();
  });

  it('shows what verifying means beside the button that does it', () => {
    const { onVerify } = renderStep({ token: TOKEN });

    expect(screen.getByText(TARGET_VERIFICATION_STATEMENT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Verify target' }));
    expect(onVerify).toHaveBeenCalledTimes(1);
  });

  it('says what the last look found, and that it keeps looking', () => {
    renderStep({ token: TOKEN, message: 'No TXT record found yet.', isWaiting: true });

    expect(screen.getByRole('status')).toHaveTextContent('No TXT record found yet.');
    expect(screen.getByRole('status')).toHaveTextContent('Looking again every few seconds');
  });

  it('is done with a verified website', () => {
    renderStep({ token: TOKEN, isVerified: true });

    expect(screen.getByRole('status')).toHaveTextContent('example.com is verified.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(published.expectedValue)).toBeNull();
  });
});
