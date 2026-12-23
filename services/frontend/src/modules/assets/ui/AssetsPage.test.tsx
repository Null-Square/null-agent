import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { formatDay } from '@shared/lib/formatDay';
import AssetsPage from './AssetsPage';

const mocks = vi.hoisted(() => ({ assets: [] as object[] }));

vi.mock('@modules/security-ops/api', () => ({
  LIST_LIMIT: 3,
  useAssetsQuery: () => ({ data: mocks.assets, isLoading: false }),
}));
vi.mock('@modules/security-ops/hooks/useNextStep', () => ({
  useNextStep: () => ({ label: 'Start an assessment', to: '/' }),
}));
vi.mock('@shared/contexts/ScopeContext', () => ({ useScope: () => ({ activeScopeId: 'scope-1' }) }));

// The design system is not mocked: the page is a composition of the shared list kit, so these tests
// draw the real search, filters and table.

const asset = (value: string, fields: object = {}) => ({
  id: value,
  kind: 'domain',
  value,
  tags: [],
  firstSeenAt: '2026-04-06T09:17:06.000Z',
  lastSeenAt: '2026-04-06T09:17:06.000Z',
  focus: { score: 14, label: 'low', reasons: [] },
  ...fields,
});

const show = (address = '/assets') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/assets/:id" element={<div>Asset detail</div>} />
      </Routes>
    </MemoryRouter>,
  );
const names = () =>
  screen.getAllByRole('button', { name: /^Open asset/ }).map((row) => row.getAttribute('aria-label')!.slice(12));

describe('AssetsPage', () => {
  beforeEach(() => {
    mocks.assets = [];
  });

  it('opens an asset', () => {
    mocks.assets = [asset('jobs.example.com')];
    show();
    fireEvent.click(screen.getByText('jobs.example.com'));

    expect(screen.getByText('Asset detail')).toBeInTheDocument();
  });

  it('puts what deserves a look first, and says why', () => {
    mocks.assets = [
      asset('marketing.example.com', { tags: ['website'] }),
      asset('api.example.com', { focus: { score: 91, label: 'critical', reasons: ['Takes payments'] } }),
    ];
    show();

    expect(names()).toEqual(['api.example.com', 'marketing.example.com']);
    expect(screen.getByText('Takes payments')).toBeInTheDocument();
    expect(screen.getAllByText(formatDay('2026-04-06T09:17:06.000Z')).length).toBeGreaterThan(0);
  });

  it('shows what its address asks for, and finds by name or tag', () => {
    mocks.assets = [asset('shop.example.com', { tags: ['checkout'] }), asset('10.0.0.7', { kind: 'ip' })];
    show('/assets?kind=ip');
    expect(names()).toEqual(['10.0.0.7']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'checkout' } });
    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'checkout' } });
    expect(names()).toEqual(['shop.example.com']);
  });

  it('says when it does not list all of them', () => {
    mocks.assets = [asset('a.example.com'), asset('b.example.com')];
    const { unmount } = show();
    expect(screen.queryByText(/seen last/)).toBeNull();
    unmount();

    mocks.assets.push(asset('c.example.com'));
    show();
    expect(screen.getByText('Only the 3 assets seen last are listed and searched here.')).toBeInTheDocument();
    expect(screen.getByText('3+')).toBeInTheDocument();
  });
});
