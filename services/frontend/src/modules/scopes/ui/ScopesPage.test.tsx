import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ScopesPage from './ScopesPage';
import { useAllScopesQuery } from '@/modules/security-ops/api';

const permissionMocks = vi.hoisted(() => ({
  has: vi.fn(() => true),
}));

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const runs = [
  { scopeId: 'scope-1', startedAt: null },
  { scopeId: 'scope-1', startedAt: minutesAgo(5) },
  { scopeId: 'scope-1', startedAt: minutesAgo(50) },
];

vi.mock('@/modules/security-ops/api', () => ({
  useAllScopesQuery: vi.fn(),
  useRunsQuery: () => ({ data: runs }),
  useCreateScopeMutation: vi.fn().mockReturnValue({ mutate: vi.fn(), isPending: false }),
}));

vi.mock('@modules/permissions', () => ({
  useOrgPermissions: () => ({
    has: permissionMocks.has,
  }),
}));

const mockScopes = vi.mocked(useAllScopesQuery);

describe('ScopesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permissionMocks.has.mockReturnValue(true);
    mockScopes.mockReturnValue({
      data: [
        {
          id: 'scope-1',
          name: 'Production',
          whiteboxEnabled: true,
          targetCount: 1,
          verifiedTargetCount: 1,
          status: 'active',
        },
        { id: 'scope-2', name: 'Old shop', status: 'archived', whiteboxEnabled: false },
      ],
      isLoading: false,
    } as any);
  });

  it('renders scopes list', async () => {
    render(
      <MemoryRouter>
        <ScopesPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Production')).toBeTruthy();
    expect(screen.getByText('Whitebox')).toBeTruthy();
    expect(screen.getAllByText('Verified').length).toBeGreaterThan(0);
    expect(screen.getByText('5 minutes ago')).toBeInTheDocument();
    expect(screen.getAllByText('Scopes')).not.toHaveLength(0);
  });

  it('opens scope creation with no plan limit notice', async () => {
    render(
      <MemoryRouter>
        <ScopesPage />
      </MemoryRouter>
    );

    const newScopeButton = screen.getByRole('button', { name: /new scope/i });
    expect(newScopeButton).not.toBeDisabled();
    
    expect(screen.queryByText(/scope limit reached/i)).not.toBeInTheDocument();
    
    fireEvent.click(newScopeButton);

    expect(screen.queryByText(/scope limit reached/i)).not.toBeInTheDocument();
  });

  it('keeps archived scopes out of the list until someone asks for them', () => {
    render(
      <MemoryRouter initialEntries={['/settings/scopes']}>
        <ScopesPage />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Old shop')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Filter by target state/ }));
    fireEvent.click(screen.getByRole('option', { name: /Archived/ }));

    expect(screen.getByText('Old shop')).toBeInTheDocument();
    expect(screen.queryByText('Production')).toBeNull();
  });

  it('leads to the archived scopes when nothing else is left', () => {
    mockScopes.mockReturnValue({
      data: [{ id: 'scope-2', name: 'Old shop', status: 'archived', whiteboxEnabled: false }],
      isLoading: false,
    } as any);
    render(
      <MemoryRouter>
        <ScopesPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('No scope in use')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show archived scopes' }));
    expect(screen.getByText('Old shop')).toBeInTheDocument();
  });
});
