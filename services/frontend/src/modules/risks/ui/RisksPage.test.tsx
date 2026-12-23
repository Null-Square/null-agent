import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RiskListItem, RiskSummary } from '@modules/security-ops/types';
import RisksPage from './RisksPage';

const mocks = vi.hoisted(() => ({ risks: [] as unknown[], summary: undefined as unknown, runs: [] as unknown[] }));

vi.mock('@modules/security-ops/api', () => ({
  useRisksQuery: () => ({ data: mocks.risks, isLoading: false }),
  useRiskSummaryQuery: () => ({ data: mocks.summary }),
  useRunsQuery: () => ({ data: mocks.runs }),
}));
vi.mock('@modules/security-ops/hooks/useNextStep', () => ({
  useNextStep: () => ({ label: 'Start an assessment', to: '/' }),
}));
vi.mock('@shared/contexts/ScopeContext', () => ({ useScope: () => ({ activeScopeId: 'scope-1' }) }));

const risk = (title: string, fields: Partial<RiskListItem> = {}): RiskListItem => ({
  id: title, key: title, title, recordKind: 'finding', severity: 'high', state: 'confirmed', cvssScore: 8.1,
  assetValue: 'shop.example.com', ...fields,
} as RiskListItem);
const summary = (fields: Partial<RiskSummary> = {}) => ({ total: mocks.risks.length, openBySeverity: {}, ...fields });

const Address = () => <p>{useLocation().pathname}</p>;
const show = (address = '/risks') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/risks" element={<RisksPage />} />
        <Route path="*" element={<Address />} />
      </Routes>
    </MemoryRouter>,
  );
const row = (title: string) => screen.getByRole('button', { name: `Open risk: ${title}` });
const titles = () => screen.getAllByRole('button', { name: /^Open risk/ }).map((element) => element.getAttribute('aria-label')!.slice(11));

describe('RisksPage', () => {
  beforeEach(() => {
    mocks.risks = [];
    mocks.summary = undefined;
    mocks.runs = [];
  });

  it('keeps the order of the server, which knows what is worst', () => {
    mocks.risks = [risk('Known to be exploited', { cvssScore: 7.5 }), risk('Higher score', { cvssScore: 9 }), risk('Unrated', { cvssScore: null })];
    show();
    expect(titles()).toEqual(['Known to be exploited', 'Higher score', 'Unrated']);
  });

  it('opens a risk, and a known weakness that is not one yet on its own page', () => {
    mocks.risks = [risk('Login bypass'), risk('CVE in openssl', { recordKind: 'exposure', id: 'match-1' })];
    const { unmount } = show();
    fireEvent.click(row('Login bypass'));
    expect(screen.getByText('/risks/Login bypass')).toBeInTheDocument();
    unmount();

    show();
    fireEvent.click(row('CVE in openssl'));
    expect(screen.getByText('/risks/advisory/match-1')).toBeInTheDocument();
  });

  it('says how serious each one is in a word, with its score when it has one', () => {
    mocks.risks = [risk('Login bypass', { severity: 'critical', cvssScore: 9.8 }), risk('Banner', { severity: 'info', cvssScore: null })];
    show();
    expect(within(row('Login bypass')).getAllByText('Critical')[0]).toBeInTheDocument();
    expect(within(row('Login bypass')).getAllByText('9.8')[0]).toBeInTheDocument();
    expect(within(row('Banner')).getAllByText('Info')[0]).toBeInTheDocument();
    expect(row('Banner')).not.toHaveTextContent(/\d\.\d/);
  });

  it('counts the open risks of the whole scope, all five severities', () => {
    mocks.risks = [risk('One')];
    mocks.summary = summary({ total: 1, openBySeverity: { critical: 2, high: 41, info: 7 } });
    show();
    const cells = screen.getByText('Open risks').parentElement!;
    expect(cells).toHaveTextContent('2Critical41High0Medium0Low7Info');
  });

  it('shows the open ones that its address asks for', () => {
    mocks.risks = [risk('Confirmed one'), risk('Fixed one', { state: 'resolved' }), risk('Maybe one', { state: 'potential' }), risk('Accepted one', { state: 'accepted' })];
    show('/risks?state=open');
    expect(titles()).toEqual(['Confirmed one', 'Maybe one']);
  });

  it('finds a risk by its asset, and shows all of them again', () => {
    mocks.risks = [risk('In the shop'), risk('In the API', { assetValue: 'api.example.com' })];
    show();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'API.' } });
    expect(titles()).toEqual(['In the API']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing like it' } });
    expect(screen.getByText('No risks match this query')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(titles()).toHaveLength(2);
  });

  it('says when there are more than it lists', () => {
    mocks.risks = [risk('One'), risk('Two')];
    mocks.summary = summary({ total: 3412 });
    show();
    expect(screen.getByText(/most serious of/)).toHaveTextContent(`Only the 2 most serious of ${(3412).toLocaleString()} risks are listed and searched here.`);
  });

  it('does not call a scope clean that nobody has tested', () => {
    const { unmount } = show();
    expect(screen.getByText('Not tested yet')).toBeInTheDocument();
    expect(screen.queryByText('Open risks')).toBeNull();
    unmount();

    mocks.runs = [{ status: 'completed' }];
    show();
    expect(screen.getByText('No risks found')).toBeInTheDocument();
  });
});
