import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useCreateAutomationMutation, useUpdateAutomationMutation } from '@/modules/security-ops/api';
import type { Automation, AutomationTriggerConfig } from '@/modules/security-ops/types';
import { useScope } from '@shared/contexts/ScopeContext';
import AutomationFormModal from './AutomationFormModal';

vi.mock('@/modules/security-ops/api', () => ({
  useCreateAutomationMutation: vi.fn(),
  useUpdateAutomationMutation: vi.fn(),
}));
vi.mock('@shared/contexts/ScopeContext', () => ({ useScope: vi.fn() }));
vi.mock('@/modules/sessions/api', () => ({
  getModelEffortLabel: (model: { displayName: string }) => model.displayName,
  useAvailableModelsQuery: () => ({ data: [{ id: 'medium', displayName: 'Medium' }] }),
}));
vi.mock('@shared/services/toastService', () => ({ toastService: { success: vi.fn(), error: vi.fn() } }));

const create = vi.fn();
const update = vi.fn();
const onClose = vi.fn();

const renderForm = (automation?: Partial<Automation>) =>
  render(
    <MemoryRouter>
      <AutomationFormModal open onClose={onClose} automation={automation as Automation} />
    </MemoryRouter>,
  );
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

const saved = (triggerConfig: AutomationTriggerConfig) => ({
  id: 'automation-1',
  name: 'Nightly',
  scopeId: 'scope-1',
  goal: 'Look again',
  workflowDiscipline: 'pentest' as const,
  complianceFrameworkKey: null,
  executionTarget: 'cloud' as const,
  triggerType: triggerConfig.type,
  triggerConfig,
});

describe('AutomationFormModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({});
    update.mockResolvedValue({});
    vi.mocked(useCreateAutomationMutation).mockReturnValue({ mutateAsync: create, isPending: false } as never);
    vi.mocked(useUpdateAutomationMutation).mockReturnValue({ mutateAsync: update, isPending: false } as never);
    vi.mocked(useScope).mockReturnValue({
      activeScopeId: 'scope-1',
      scopes: [{ id: 'scope-1', name: 'Production', complianceFrameworks: ['soc2', 'pci_dss'] }],
    } as never);
  });

  it('creates a compliance automation for the chosen framework and schedule', async () => {
    renderForm();
    expect(screen.getByRole('button', { name: 'Create automation' })).toBeDisabled();

    fill('Name', 'PCI check');
    fill('Goal', 'Assess PCI DSS readiness.');
    fireEvent.click(screen.getByRole('button', { name: 'Compliance' }));
    expect(screen.queryByRole('option', { name: /hipaa/i })).toBeNull();
    fill('Framework', 'pci_dss');
    fill('Time', '14:05');
    fill('Time zone', 'Europe/London');
    fireEvent.click(screen.getByRole('button', { name: 'Thursday' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create automation' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'PCI check',
        scopeId: 'scope-1',
        workflowDiscipline: 'compliance',
        complianceFrameworkKey: 'pci_dss',
        triggerType: 'scheduled',
        triggerConfig: { type: 'scheduled', cron: '5 14 * * 1,4', timezone: 'Europe/London' },
        isActive: true,
      }),
    );
  });

  it.each<[string, AutomationTriggerConfig]>([
    ['a cron pattern', { type: 'scheduled', cron: '*/30 1-5 * * *', timezone: 'Asia/Tokyo' }],
    ['a range of days', { type: 'scheduled', cron: '30 22 * * 1-5', timezone: 'Asia/Tokyo' }],
    ['an interval', { type: 'continuous', intervalMinutes: 90 }],
    ['an event with a filter', { type: 'event', eventType: 'finding_created', filter: { severity: 'critical' } }],
  ])('leaves %s alone when only the name is edited', async (_name, triggerConfig) => {
    renderForm(saved(triggerConfig));
    fill('Name', 'Renamed');
    fireEvent.click(screen.getByRole('button', { name: 'Save automation' }));

    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0][0]).toMatchObject({ id: 'automation-1', name: 'Renamed' });
    expect(update.mock.calls[0][0]).not.toHaveProperty('triggerConfig');
    expect(update.mock.calls[0][0]).not.toHaveProperty('isActive');
  });

  it('changes one part of a schedule and keeps the rest', async () => {
    renderForm(saved({ type: 'scheduled', cron: '30 22 * * 1-5', timezone: 'Asia/Tokyo' }));
    expect(screen.getByLabelText('Time')).toHaveValue('22:30');

    fill('Time', '23:15');
    fireEvent.click(screen.getByRole('button', { name: 'Save automation' }));

    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0][0]).toMatchObject({
      triggerType: 'scheduled',
      triggerConfig: { type: 'scheduled', cron: '15 23 * * 1,2,3,4,5', timezone: 'Asia/Tokyo' },
    });
  });

  it('says where to choose a framework when the scope has none', () => {
    vi.mocked(useScope).mockReturnValue({ activeScopeId: 'scope-1', scopes: [{ id: 'scope-1', name: 'Production' }] } as never);
    renderForm();
    fill('Name', 'PCI check');
    fill('Goal', 'Assess it.');
    fireEvent.click(screen.getByRole('button', { name: 'Compliance' }));

    expect(screen.getByRole('link', { name: /scope page/ })).toHaveAttribute('href', expect.stringContaining('/scopes/scope-1'));
    expect(screen.getByRole('button', { name: 'Create automation' })).toBeDisabled();
  });

  it('keeps the form open and says why the server refused', async () => {
    create.mockRejectedValue({
      response: {
        status: 400,
        data: {
          code: 'validation.constraint_violated',
          message: 'This scope is archived.',
          httpStatus: 400,
          userMessage: 'This scope is archived.',
          retryable: false,
        },
      },
    });
    renderForm();
    fill('Name', 'Nightly');
    fill('Goal', 'Look again');
    fireEvent.click(screen.getByRole('button', { name: 'Create automation' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This scope is archived.');
    expect(onClose).not.toHaveBeenCalled();
  });
});
