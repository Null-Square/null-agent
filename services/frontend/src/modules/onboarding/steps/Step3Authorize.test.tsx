import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Step3Authorize from './Step3Authorize';

const renderStep = (isVerified = false) =>
  render(<Step3Authorize website="example.com" isVerified={isVerified} organizationName="Acme" />);

describe('Step3Authorize', () => {
  it('states the terms the statement covers', () => {
    renderStep();

    expect(screen.getByText('What you are authorizing')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
    expect(screen.getByText('example.com')).toBeInTheDocument();
    expect(screen.getByText('Bounded proof of concept')).toBeInTheDocument();
    expect(screen.getByText('This computer')).toBeInTheDocument();
    expect(screen.getByText(/I confirm that my organization owns the targets/i)).toBeInTheDocument();
  });

  /* Authorization is a decision, not a form field: there is one action, and it
     is the wizard's primary button. Offering "No" would be a dead end. */
  it('offers no checkbox and no button of its own', () => {
    renderStep();

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says that nothing is tested before the website is verified', () => {
    renderStep();

    expect(screen.getByText('Not verified yet')).toBeInTheDocument();
    expect(screen.getByText(/nothing is tested until then/i)).toBeInTheDocument();
  });

  it('says a verified website is ready, without claiming a test has started', () => {
    renderStep(true);

    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText(/you can start the first assessment/i)).toBeInTheDocument();
  });
});
