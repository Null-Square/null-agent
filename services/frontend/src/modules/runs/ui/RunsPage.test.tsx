/* @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RunsPage from './RunsPage';
import { useRunsQuery } from '@/modules/security-ops/api';

vi.mock('@/modules/security-ops/api', () => ({
  LIST_LIMIT: 3,
  useRunsQuery: vi.fn(),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: () => ({ activeScopeId: 'scope-demo-acme', scopes: [], isLoading: false }),
}));

vi.mock('@modules/security-ops/hooks/useNextStep', () => ({
  useNextStep: () => ({ label: 'Add a scope', to: '/scopes' }),
}));

vi.mock('@shared/ui/TimeAgo', () => ({
  TimeAgo: ({ date }: { date: string }) => <span>{date}</span>,
}));

// The design system is NOT mocked — the page is composition over the shared
// list kit, so these tests render the real QueryBar / RecordTable and would
// catch the page growing its own list again.

const mockUseRunsQuery = vi.mocked(useRunsQuery);

const run = (overrides: object) => ({
  id: 'run-1',
  displayId: 'RUN-1042',
  title: 'Authenticated surface review',
  goal: 'Validate export authorization controls',
  scopeId: 'scope-demo-acme',
  scopeName: 'Acme Retail Production',
  status: 'completed',
  trigger: 'manual',
  startedAt: '2026-04-06T09:00:00.000Z',
  findingsDiscovered: 4,
  ...overrides,
});

const show = (...runs: object[]) => showAt('/runs', ...runs);

const showAt = (address: string, ...runs: object[]) => {
  mockUseRunsQuery.mockReturnValue({ data: runs, isLoading: false } as never);
  return render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/runs" element={<RunsPage />} />
        <Route path="/runs/:id" element={<div>Run Detail</div>} />
      </Routes>
    </MemoryRouter>,
  );
};

describe('RunsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('leaves polling to the query, which stops once nothing is at work', () => {
    show();

    expect(mockUseRunsQuery).toHaveBeenCalledWith({ scopeId: 'scope-demo-acme' });
  });

  it('opens an assessment', () => {
    show(run({}));

    fireEvent.click(screen.getByText('Authenticated surface review'));

    expect(screen.getByText('Run Detail')).toBeInTheDocument();
  });

  it('says when each one started, and names its scope only when it is another one', () => {
    show(
      run({}),
      run({ id: 'run-2', title: 'Password reset', goal: 'Test the reset', status: 'queued', startedAt: null }),
      run({ id: 'run-3', title: 'Old shop', goal: 'Test the shop', scopeId: 'scope-other', scopeName: 'Old shop scope' }),
    );

    expect(screen.getAllByText('2026-04-06T09:00:00.000Z').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not started').length).toBeGreaterThan(0);
    expect(screen.getByText('Validate export authorization controls')).toBeInTheDocument();
    expect(screen.getByText('Old shop scope: Test the shop')).toBeInTheDocument();
  });

  it('always offers the next assessment, once', () => {
    const { unmount } = show(run({}));
    expect(screen.getAllByRole('link', { name: /start an assessment|add|verify|continue/i })).toHaveLength(1);
    unmount();

    show();
    expect(screen.getAllByRole('link', { name: /start an assessment|add|verify|continue/i })).toHaveLength(1);
  });

  it('finds an assessment by its name or goal', () => {
    show(run({}), run({ id: 'run-2', title: 'Password reset', goal: 'Test the reset' }));

    fireEvent.change(screen.getByPlaceholderText('Search by name or goal'), { target: { value: 'export' } });

    expect(screen.getByText('Authenticated surface review')).toBeInTheDocument();
    expect(screen.queryByText('Password reset')).toBeNull();
  });

  it('shows the state that its address asks for', () => {
    showAt('/runs?status=failed', run({}), run({ id: 'run-2', title: 'Password reset', status: 'failed' }));

    expect(screen.getByText('Password reset')).toBeInTheDocument();
    expect(screen.queryByText('Authenticated surface review')).toBeNull();
  });

  it('says when it does not list all of them', () => {
    const { unmount } = show(run({}), run({ id: 'run-2' }));
    expect(screen.queryByText(/latest assessments/)).toBeNull();
    unmount();

    show(run({}), run({ id: 'run-2' }), run({ id: 'run-3' }));
    expect(screen.getByText('Only the 3 latest assessments are listed and searched here.')).toBeInTheDocument();
    expect(screen.getByText('3+')).toBeInTheDocument();
  });
});
