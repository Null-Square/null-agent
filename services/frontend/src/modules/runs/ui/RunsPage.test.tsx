/* @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RunsPage from './RunsPage';
import { useRunsQuery } from '@/modules/security-ops/api';

vi.mock('@/modules/security-ops/api', () => ({
  useRunsQuery: vi.fn(),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: () => ({ activeScopeId: 'scope-demo-acme', scopes: [], isLoading: false }),
}));

vi.mock('@modules/auth/api/useProfile', () => ({
  useProfile: () => ({ profile: null }),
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

const show = (...runs: object[]) => {
  mockUseRunsQuery.mockReturnValue({ data: runs, isLoading: false } as never);
  return render(
    <MemoryRouter initialEntries={['/runs']}>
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
    expect(screen.getAllByText('Not yet').length).toBeGreaterThan(0);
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
});
