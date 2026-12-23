import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionControl } from './SessionControl';

const actions = vi.hoisted(() => ({ stopSession: vi.fn(), startSession: vi.fn(), isStopping: false, isStarting: false }));
vi.mock('@modules/sessions/model', () => ({ useSessionActions: () => actions }));

const show = (state: React.ComponentProps<typeof SessionControl>['state']) =>
  render(<SessionControl sessionId="session-1" state={state} />);

describe('SessionControl', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['executing', 'recovering', 'waiting_credits', 'waiting_approval'] as const)('can stop an agent while it is %s', (condition) => {
    show({ desiredExecution: 'running', condition });

    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(actions.stopSession).toHaveBeenCalledWith('session-1');
  });

  it.each([
    ['was stopped', { desiredExecution: 'stopped', condition: 'idle' }],
    ['needs a person', { desiredExecution: 'running', condition: 'waiting_prerequisite', blockedReason: 'awaiting_user' }],
    ['is done', { status: 'completed' }],
  ] as const)('lets an agent go on that %s', (_, state) => {
    show(state);

    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(actions.startSession).toHaveBeenCalledWith('session-1');
  });

  it('shows nothing for an agent that has nothing to do', () => {
    expect(show({ status: 'idle' }).container).toBeEmptyDOMElement();
  });
});
