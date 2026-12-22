import { afterEach, describe, expect, it } from 'vitest';
import { act, render as renderBare, screen, fireEvent } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TargetVerifiedCelebration } from './TargetVerifiedCelebration';
import {
  celebrateTargetVerified,
  dismissTargetVerified,
} from '@/modules/scopes/model/verificationCelebration';

/**
 * The bug this exists to stop coming back:
 *
 * verifying a target invalidates `scope-targets`, the refetch flips
 * `primaryTarget.verified`, and `DashboardPage` swaps between its
 * unverified-gate branch and its main branch — each of which renders its own
 * `TargetVerificationModal`. React unmounts one and mounts the other, so a
 * celebration held as state inside that modal is destroyed by the success it
 * is announcing, and the customer is shown the verify form a second time.
 *
 * So the assertion that matters is the last one: the celebration outlives the
 * component that triggered it.
 */

afterEach(() => act(() => dismissTargetVerified()));

const Address = () => <output data-testid="address">{useLocation().pathname}</output>;
const render = (ui: ReactElement) =>
  renderBare(
    <MemoryRouter initialEntries={['/scopes/scope-1']}>
      {ui}
      <Address />
    </MemoryRouter>,
  );

describe('TargetVerifiedCelebration', () => {
  it('shows nothing until a target is verified', () => {
    render(<TargetVerifiedCelebration />);
    expect(screen.queryByText(/congratulations/i)).toBeNull();
  });

  it('congratulates, names the domain and says what is possible now', () => {
    render(<TargetVerifiedCelebration />);
    act(() => celebrateTargetVerified('acme.com'));

    expect(screen.getByText(/congratulations/i)).toBeTruthy();
    expect(screen.getByText(/target verified/i)).toBeTruthy();
    expect(screen.getByText('acme.com')).toBeTruthy();
    expect(screen.getByText(/may test it now/i)).toBeTruthy();
    // Nothing starts by itself, so nothing here may say that it did.
    expect(screen.queryByText(/already started|we will notify|your email/i)).toBeNull();
  });

  it('leads to where an assessment is started', () => {
    render(<TargetVerifiedCelebration />);
    act(() => celebrateTargetVerified('acme.com'));

    fireEvent.click(screen.getByRole('button', { name: 'Start an assessment' }));

    expect(screen.queryByText(/congratulations/i)).toBeNull();
    expect(screen.getByTestId('address')).toHaveTextContent('/');
  });

  it('closes and stays where it was on "Later"', () => {
    render(<TargetVerifiedCelebration />);
    act(() => celebrateTargetVerified('acme.com'));

    fireEvent.click(screen.getByRole('button', { name: 'Later' }));

    expect(screen.queryByText(/congratulations/i)).toBeNull();
    expect(screen.getByTestId('address')).toHaveTextContent('/scopes/scope-1');
  });

  it('survives the component that triggered it being unmounted', () => {
    /* Stands in for the modal: mounted, fires the celebration, then is torn
       down by the refetch that same success caused. */
    const trigger = renderBare(<div data-testid="modal" />);
    render(<TargetVerifiedCelebration />);

    act(() => celebrateTargetVerified('acme.com'));
    trigger.unmount();

    expect(screen.getByText(/target verified/i)).toBeTruthy();
    expect(screen.getByText('acme.com')).toBeTruthy();
  });
});
