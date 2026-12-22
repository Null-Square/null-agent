import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RunnersPage from './RunnersPage';
import type { OrgCapability } from '@modules/permissions';
import { useRunnersQuery } from '@/modules/security-ops/api';

const permissions = vi.hoisted(() => ({ has: vi.fn<(capability: OrgCapability) => boolean>() }));
vi.mock('@modules/permissions', () => ({ useOrgPermissions: () => permissions }));

vi.mock('@/modules/security-ops/api', () => ({
  useRunnersQuery: vi.fn(),
  useDeployRunnerMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useRunnerDetailQuery: () => ({ data: undefined }),
}));

const runner = (fields: Record<string, unknown>) => ({
  id: 'r1', name: 'Berlin office', type: 'private', status: 'online', platform: 'docker', metadata: {}, assignedScopes: [], ...fields,
});

const show = (runners: unknown[]) => {
  vi.mocked(useRunnersQuery).mockReturnValue({ data: runners, isLoading: false } as never);
  render(<MemoryRouter><RunnersPage /></MemoryRouter>);
};

describe('RunnersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permissions.has.mockImplementation((capability) => capability === 'org.runner.manage');
  });

  it('opens the dialog that adds a runner', () => {
    show([]);
    fireEvent.click(screen.getByRole('button', { name: 'Add a runner' }));
    expect(screen.getByRole('dialog', { name: 'Add a runner' })).toBeInTheDocument();
  });

  it.each([['without runners', []], ['with runners', [runner({})]]])(
    'offers nothing that the server would refuse, %s',
    (_name, runners) => {
      permissions.has.mockReturnValue(false);
      show(runners);
      expect(screen.queryByRole('button', { name: 'Add a runner' })).toBeNull();
    },
  );

  it.each([
    [{ status: 'online' }, 'Connected'],
    [{ status: 'online', metadata: { healthState: 'awaiting_redeploy' } }, 'Connected'],
    [{ status: 'offline', metadata: { healthState: 'awaiting_redeploy' } }, 'Needs its new token'],
    [{ status: 'offline', metadata: { healthState: 'awaiting_connect' } }, 'Not started yet'],
    [{ status: 'offline', metadata: { healthState: 'upgrade_required' } }, 'Upgrade required'],
    [{ status: 'offline', metadata: { healthState: 'offline' } }, 'Offline'],
  ])('says how it stands with a runner: %j', (fields, words) => {
    show([runner({ assignedScopes: ['s1'], ...fields })]);
    expect(screen.getByRole('button', { name: /Berlin office/ })).toHaveTextContent(words);
    expect(screen.getByText('docker · 1 scope')).toBeInTheDocument();
  });
});
