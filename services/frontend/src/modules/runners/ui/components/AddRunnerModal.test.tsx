import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AddRunnerModal from './AddRunnerModal';
import { useDeployRunnerMutation, useRunnerDetailQuery } from '@/modules/security-ops/api';

vi.mock('@/modules/security-ops/api', () => ({
  useDeployRunnerMutation: vi.fn(),
  useRunnerDetailQuery: vi.fn(),
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual('react-router-dom')),
  useNavigate: () => mockNavigate,
}));

const newRunner = {
  id: 'r1',
  name: 'Berlin office',
  status: 'offline',
  metadata: { healthState: 'awaiting_connect' } as Record<string, string>,
};

describe('AddRunnerModal', () => {
  const onClose = vi.fn();
  const addRunner = vi.fn();

  const serverKnows = (runner: Partial<typeof newRunner> | undefined) =>
    vi.mocked(useRunnerDetailQuery).mockReturnValue({ data: runner && { ...newRunner, ...runner } } as never);

  const show = (open = true) => render(<MemoryRouter><AddRunnerModal open={open} onClose={onClose} /></MemoryRouter>);

  const add = () => {
    show();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Berlin office ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add runner' }));
    act(() => {
      addRunner.mock.calls[0][1].onSuccess({ runner: newRunner, token: 'secret-token', installCommand: 'docker run -e TOKEN=secret-token' });
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useDeployRunnerMutation).mockReturnValue({ mutate: addRunner, isPending: false, isError: false } as never);
    serverKnows(undefined);
  });

  it('is not there until it is opened', () => {
    show(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for a name first', () => {
    show();
    expect(screen.getByRole('dialog', { name: 'Add a runner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add runner' })).toBeDisabled();
  });

  it('then shows how to start the runner', () => {
    add();

    expect(addRunner).toHaveBeenCalledWith({ name: 'Berlin office', type: 'private', platform: 'docker' }, expect.anything());
    expect(screen.getByRole('dialog', { name: 'Start Berlin office' })).toBeInTheDocument();
    expect(screen.getByText('docker run -e TOKEN=secret-token')).toBeInTheDocument();
    expect(screen.getByText('secret-token')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Not started yet');
  });

  it('says when the runner has signed in', () => {
    serverKnows({ status: 'online', metadata: { healthState: 'connected' } });
    add();
    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByRole('status')).toHaveTextContent('Choose it on the page of each scope');
  });

  it('says why the server refuses a runner', () => {
    serverKnows({ metadata: { healthState: 'upgrade_required', healthMessage: 'This runner is too old.' } });
    add();
    expect(screen.getByRole('status')).toHaveTextContent('Upgrade required');
    expect(screen.getByRole('status')).toHaveTextContent('This runner is too old.');
  });

  it('keeps the dialog open and says why a runner could not be added', () => {
    vi.mocked(useDeployRunnerMutation).mockReturnValue({
      mutate: addRunner, isPending: false, isError: true, error: new Error('offline'),
    } as never);
    show();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leads to the page of the new runner', () => {
    add();
    fireEvent.click(screen.getByRole('button', { name: 'Open this runner' }));
    expect(mockNavigate).toHaveBeenCalledWith('/runners/r1');
  });
});
