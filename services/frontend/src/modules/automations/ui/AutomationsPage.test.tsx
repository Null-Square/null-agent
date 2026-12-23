import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AutomationsPage from './AutomationsPage';
import {
  useAutomationsQuery,
  useToggleAutomationMutation,
  useRunAutomationNowMutation,
  useDeleteAutomationMutation,
  useCreateAutomationMutation,
  useUpdateAutomationMutation,
  useRunsQuery,
} from '@/modules/security-ops/api';
import { confirmAction } from '@shared/services/confirmAction';
import { useScope } from '@shared/contexts/ScopeContext';
import { useAvailableModelsQuery } from '@/modules/sessions/api';

vi.mock('@/modules/security-ops/api', () => ({
  useAutomationsQuery: vi.fn(),
  useToggleAutomationMutation: vi.fn(),
  useRunAutomationNowMutation: vi.fn(),
  useDeleteAutomationMutation: vi.fn(),
  useCreateAutomationMutation: vi.fn(),
  useUpdateAutomationMutation: vi.fn(),
  useRunsQuery: vi.fn(),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: vi.fn(),
}));

const permissions = vi.hoisted(() => ({ has: vi.fn((_capability: string) => true) }));
vi.mock('@modules/permissions', () => ({ useOrgPermissions: () => permissions }));

vi.mock('@shared/services/confirmAction', () => ({ confirmAction: vi.fn() }));

vi.mock('@/modules/sessions/api', () => ({
  getModelEffortLabel: (model: { category: string }) => `${model.category[0]?.toUpperCase()}${model.category.slice(1)}`,
  useAvailableModelsQuery: vi.fn(),
}));

const mockUseAutomationsQuery = vi.mocked(useAutomationsQuery);
const mockMutation = { mutate: vi.fn(), isPending: false } as any;
const mockUseScope = vi.mocked(useScope);
const mockUseRunsQuery = vi.mocked(useRunsQuery);
const mockUseAvailableModelsQuery = vi.mocked(useAvailableModelsQuery);

describe('AutomationsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseScope.mockReturnValue({
       activeScopeId: 'scope-1',
       scopes: [{ id: 'scope-1', name: 'Production' }, { id: 'scope-2', name: 'Staging' }],
       isLoading: false,
    } as any);
    vi.mocked(useToggleAutomationMutation).mockReturnValue(mockMutation);
    vi.mocked(useRunAutomationNowMutation).mockReturnValue(mockMutation);
    vi.mocked(useDeleteAutomationMutation).mockReturnValue(mockMutation);
    vi.mocked(useCreateAutomationMutation).mockReturnValue(mockMutation);
    vi.mocked(useUpdateAutomationMutation).mockReturnValue(mockMutation);

    permissions.has.mockReturnValue(true);

    mockUseAutomationsQuery.mockReturnValue({
      data: [
        {
          id: 'auto-1',
          name: 'Daily Scan',
          scopeId: 'scope-1',
          scopeName: 'Production',
          modelCategory: 'medium',
          workflowDiscipline: 'pentest',
          complianceFrameworkKey: null,
          goal: 'Attack surface discovery for production scope',
          triggerType: 'scheduled',
          triggerConfig: { type: 'scheduled', cron: '0 0 * * *', timezone: 'UTC' },
          isActive: true,
          nextRunAt: new Date().toISOString(),
          lastRunAt: new Date().toISOString(),
        },
        {
          id: 'auto-2',
          name: 'Nightly Staging',
          scopeId: 'scope-2',
          scopeName: 'Staging',
          modelCategory: 'medium',
          workflowDiscipline: 'compliance',
          complianceFrameworkKey: 'soc2',
          goal: 'Monitor staging continuously',
          triggerType: 'continuous',
          triggerConfig: { type: 'continuous', intervalMinutes: 360 },
          isActive: true,
          nextRunAt: null,
          lastRunAt: new Date().toISOString(),
        },
      ],
      isLoading: false,
    } as any);

    mockUseRunsQuery.mockReturnValue({
      data: [],
      isLoading: false,
    } as any);
    mockUseAvailableModelsQuery.mockReturnValue({
      data: [
        {
          id: 'medium',
          category: 'medium',
          displayName: 'Medium',
          description: 'Balanced category',
          isDefault: true,
          availableCount: 1,
        },
      ],
      isLoading: false,
    } as any);
  });

  it('renders automation list', async () => {
    render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByPlaceholderText(/search automations/i)).toBeTruthy();
    expect(screen.getByText('Daily Scan')).toBeTruthy();
    expect(screen.getByText(/^Pentest · Every day at 12:00.AM \(UTC\)$/)).toBeTruthy();
    expect(screen.queryByText('Nightly Staging')).not.toBeInTheDocument();
  });

  it('updates the list when the active scope changes', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Daily Scan')).toBeInTheDocument();
    expect(screen.queryByText('Nightly Staging')).not.toBeInTheDocument();

    mockUseScope.mockReturnValue({
      activeScopeId: 'scope-2',
      scopes: [{ id: 'scope-1', name: 'Production' }, { id: 'scope-2', name: 'Staging' }],
      isLoading: false,
    } as any);

    rerender(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Nightly Staging')).toBeInTheDocument();
    expect(screen.queryByText('Daily Scan')).not.toBeInTheDocument();
  });

  it('offers nothing that changes an automation to someone who may only look', async () => {
    permissions.has.mockReturnValue(false);
    render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Daily Scan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new automation/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Run Daily Scan now/ })).toBeNull();
    expect(permissions.has).toHaveBeenCalledWith('org.automation.manage');
  });

  it('deletes only after a yes', async () => {
    const remove = { ...mockMutation, mutate: vi.fn() };
    vi.mocked(useDeleteAutomationMutation).mockReturnValue(remove);
    render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    );

    vi.mocked(confirmAction).mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Daily Scan' }));
    await waitFor(() => expect(confirmAction).toHaveBeenCalledOnce());
    expect(remove.mutate).not.toHaveBeenCalled();

    vi.mocked(confirmAction).mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Daily Scan' }));
    await waitFor(() => expect(remove.mutate).toHaveBeenCalledWith('auto-1', expect.anything()));
  });

  it('marks an automation that could not start, and cannot start one twice', () => {
    const [daily] = mockUseAutomationsQuery().data!;
    mockUseAutomationsQuery.mockReturnValue({ data: [{ ...daily, deferredReason: 'No model is connected.' }] } as any);
    vi.mocked(useRunAutomationNowMutation).mockReturnValue({ ...mockMutation, isPending: true, variables: 'auto-1' });
    render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    );

    expect(screen.getAllByText('Could not start').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Run Daily Scan now' })).toBeDisabled();
  });
});
