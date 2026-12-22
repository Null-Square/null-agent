import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RunnerDetailPage from './RunnerDetailPage';
import { useDeleteRunnerMutation, useRotateRunnerTokenMutation, useRunnerDetailQuery } from '@/modules/security-ops/api';
import { confirmAction } from '@shared/services/confirmAction';

vi.mock('@/modules/security-ops/api', () => ({
  useRunnerDetailQuery: vi.fn(),
  useRotateRunnerTokenMutation: vi.fn(),
  useDeleteRunnerMutation: vi.fn(),
}));

vi.mock('@shared/services/confirmAction', () => ({ confirmAction: vi.fn() }));

const mockConfirm = vi.mocked(confirmAction);
const mockUseRunnerDetailQuery = vi.mocked(useRunnerDetailQuery);
const mockUseRotateRunnerTokenMutation = vi.mocked(useRotateRunnerTokenMutation);
const mockUseDeleteRunnerMutation = vi.mocked(useDeleteRunnerMutation);

describe('RunnerDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseRunnerDetailQuery.mockReturnValue({
      data: {
        id: 'runner-1',
        organizationId: 'org-1',
        name: 'Private Ranger',
        type: 'private',
        status: 'online',
        platform: 'linux',
        architecture: null,
        ipAddress: '1.2.3.4',
        version: 'shell-server/1.0.0',
        lastHeartbeatAt: new Date().toISOString(),
        metadata: {
          healthState: 'connected',
          healthMessage: 'Runner connected to control plane.',
        },
        assignedScopes: [],
        scopes: [],
        recentRuns: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      isLoading: false,
    } as any);

    const mockMutation = { mutate: vi.fn(), isPending: false } as any;
    mockUseRotateRunnerTokenMutation.mockReturnValue(mockMutation);
    mockUseDeleteRunnerMutation.mockReturnValue(mockMutation);
    mockConfirm.mockResolvedValue(true);
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(),
      },
    });
  });

  it('renders runner details', async () => {
    render(
      <MemoryRouter initialEntries={['/runners/runner-1']}>
        <Routes>
          <Route path="/runners/:id" element={<RunnerDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Private Ranger')).toBeInTheDocument();
    expect(screen.getByText('1.2.3.4')).toBeInTheDocument();
    expect(screen.getByText('linux')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replace token' })).toBeInTheDocument();
  });

  it('shows offline health banner when runner requires upgrade', async () => {
    mockUseRunnerDetailQuery.mockReturnValue({
      data: {
        id: 'runner-1',
        organizationId: 'org-1',
        name: 'Private Ranger',
        type: 'private',
        status: 'offline',
        platform: 'linux',
        architecture: null,
        ipAddress: null,
        version: null,
        lastHeartbeatAt: null,
        metadata: {
          healthState: 'upgrade_required',
          healthMessage: 'Runner upgrade required.',
        },
        assignedScopes: [],
        scopes: [],
        recentRuns: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      isLoading: false,
    } as any);

    render(
      <MemoryRouter initialEntries={['/runners/runner-1']}>
        <Routes>
          <Route path="/runners/:id" element={<RunnerDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await screen.findAllByText('Upgrade required')).length).toBeGreaterThan(0);
    expect(screen.getByText('Runner upgrade required.')).toBeInTheDocument();
  });

  it('handles token rotation flow', async () => {
    const mutateMock = vi.fn();
    mockUseRotateRunnerTokenMutation.mockReturnValue({ mutate: mutateMock, isPending: false } as any);

    render(
      <MemoryRouter initialEntries={['/runners/runner-1']}>
        <Routes>
          <Route path="/runners/:id" element={<RunnerDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Replace token' }));

    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith('runner-1', expect.anything()));
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Replace the token of this runner?' }));

    act(() => {
      mutateMock.mock.calls[0][1].onSuccess({
        token: 'new-rotated-token',
        installCommand: 'docker run ...',
      });
    });

    expect(await screen.findByText('new-rotated-token')).toBeInTheDocument();
    expect(screen.getByText('docker run ...')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('new-rotated-token')).toBeNull();
  });

  it('changes nothing when the question is answered with no', async () => {
    const mutateMock = vi.fn();
    mockConfirm.mockResolvedValue(false);
    mockUseDeleteRunnerMutation.mockReturnValue({ mutate: mutateMock, isPending: false } as any);

    render(
      <MemoryRouter initialEntries={['/runners/runner-1']}>
        <Routes>
          <Route path="/runners/:id" element={<RunnerDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete runner' }));

    await waitFor(() => expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({
      description: expect.stringContaining('Assessments that are still going on it are stopped.'),
    })));
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it('says that a runner is not here instead of loading forever', () => {
    mockUseRunnerDetailQuery.mockReturnValue({ data: undefined, isLoading: false } as any);

    render(
      <MemoryRouter initialEntries={['/runners/bad-id']}>
        <Routes>
          <Route path="/runners/:id" element={<RunnerDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('This runner is not here')).toBeInTheDocument();
  });
});
