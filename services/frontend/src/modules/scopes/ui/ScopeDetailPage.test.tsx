import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ScopeDetailPage from './ScopeDetailPage';
import {
  useArchiveScopeMutation,
  useRestoreScopeMutation,
  useScopeDetailQuery,
  useScopeTargetsQuery,
  useRunsQuery,
  useAssetsQuery,
  useUpdateScopeMutation,
} from '@/modules/security-ops/api';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { confirmAction } from '@shared/services/confirmAction';

const permissionMocks = vi.hoisted(() => ({
  has: vi.fn((_capability: string) => true),
}));

vi.mock('@shared/services/confirmAction', () => ({ confirmAction: vi.fn() }));

vi.mock('@/modules/security-ops/api', () => ({
  useArchiveScopeMutation: vi.fn(),
  useRestoreScopeMutation: vi.fn(),
  useScopeDetailQuery: vi.fn(),
  useScopeTargetsQuery: vi.fn(),
  useRunsQuery: vi.fn(),
  useAssetsQuery: vi.fn(),
  useUpdateScopeMutation: vi.fn(),
}));

vi.mock('@modules/permissions', () => ({
  useOrgPermissions: () => ({
    has: permissionMocks.has,
  }),
}));

// The Code row is tested on its own (ScopeCodeSource.test.tsx); here only its place.
vi.mock('./components/ScopeCodeSource', () => ({
  default: ({ scopeId }: { scopeId: string }) => <button type="button">Code {scopeId}</button>,
}));

const updateScope = { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null } as any;
const archiveScope = { mutate: vi.fn(), isPending: false } as any;
const restoreScope = { mutate: vi.fn(), isPending: false } as any;

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/settings/scopes/scope-1']}>
      <Routes>
        <Route path="/settings/scopes/:id" element={<ScopeDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('ScopeDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permissionMocks.has.mockReturnValue(true);
    vi.mocked(useArchiveScopeMutation).mockReturnValue(archiveScope);
    vi.mocked(useRestoreScopeMutation).mockReturnValue(restoreScope);

    vi.mocked(useScopeDetailQuery).mockReturnValue({
      data: {
        id: 'scope-1',
        name: 'Production Environment',
        whiteboxEnabled: false,
        connectedRepoCount: 0,
        accessMaterialCount: 0,
      },
      isLoading: false,
    } as any);
    
    vi.mocked(useScopeTargetsQuery).mockReturnValue({ data: [], isLoading: false } as any);
    vi.mocked(useRunsQuery).mockReturnValue({ data: [], isLoading: false } as any);
    vi.mocked(useAssetsQuery).mockReturnValue({ data: [], isLoading: false } as any);
    vi.mocked(useUpdateScopeMutation).mockReturnValue(updateScope);
  });

  it('renders scope details', async () => {
    render(
      <MemoryRouter initialEntries={['/settings/scopes/scope-1']}>
        <Routes>
          <Route path="/settings/scopes/:id" element={<ScopeDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Production Environment' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^targets/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /rules of engagement/i })).toBeInTheDocument();
    /* Compliance maps findings to a framework and narrows nothing, so it is its
       own card rather than a third thing under the rules. */
    expect(screen.getByRole('button', { name: /^compliance/i })).toBeInTheDocument();
    // Code sits between the rules and compliance.
    const rules = screen.getByRole('button', { name: /rules of engagement/i });
    const code = screen.getByRole('button', { name: 'Code scope-1' });
    const compliance = screen.getByRole('button', { name: /^compliance/i });
    expect(rules.compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(code.compareDocumentPosition(compliance) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/authorization required/i)).not.toBeInTheDocument();
    // The GitHub repository section is gone: it needed NullSquare's GitHub App.
    expect(screen.queryByRole('button', { name: /repositories/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'STRATEGY' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'OBSERVATIONS' })).not.toBeInTheDocument();
  });

  it('archives the scope only after a yes', async () => {
    renderPage();
    const archive = screen.getByRole('button', { name: 'Archive scope' });

    vi.mocked(confirmAction).mockResolvedValueOnce(false);
    fireEvent.click(archive);
    await waitFor(() => expect(confirmAction).toHaveBeenCalledOnce());
    expect(archiveScope.mutate).not.toHaveBeenCalled();

    vi.mocked(confirmAction).mockResolvedValueOnce(true);
    fireEvent.click(archive);
    await waitFor(() => expect(archiveScope.mutate).toHaveBeenCalledWith('scope-1', expect.anything()));
  });

  it('is read-only while archived, and offers to restore', () => {
    vi.mocked(useScopeDetailQuery).mockReturnValue({
      data: { id: 'scope-1', name: 'Old shop', status: 'archived', whiteboxEnabled: false },
    } as any);
    renderPage();

    expect(screen.getByText('This scope is archived')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive scope' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Restore scope' }));
    expect(restoreScope.mutate).toHaveBeenCalledWith('scope-1', expect.anything());
  });

  it('offers neither to someone who may only read scopes', () => {
    permissionMocks.has.mockReturnValue(false);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Archive scope' })).toBeNull();
  });

  it('keeps a refused change, with the words of the server, until it is saved or discarded', () => {
    const refusal = 'Name 10.20.0.0/24 in NULL_AI_PRIVATE_NETWORKS in the .env file first.';
    vi.mocked(useUpdateScopeMutation).mockReturnValue({
      ...updateScope,
      error: new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, refusal),
    });
    renderPage();
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add target' }));
    fireEvent.change(screen.getByLabelText('Domain or IP address'), { target: { value: '10.20.0.0/24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add target' }));

    expect(screen.getByText('10.20.0.0/24')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(refusal);

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(updateScope.reset).toHaveBeenCalled();
  });

  it('does not show a count it could not read as zero', () => {
    vi.mocked(useAssetsQuery).mockReturnValue({ data: undefined, isError: true } as any);
    vi.mocked(useScopeTargetsQuery).mockReturnValue({ data: undefined, isError: true } as any);
    renderPage();

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('Missing')).toBeNull();
  });
});
