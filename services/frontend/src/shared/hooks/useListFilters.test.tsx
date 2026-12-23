import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listAsLeft } from '@shared/lib/listAddress';
import { useListFilters } from './useListFilters';

const CHOICES = { severity: ['all', 'high', 'low'], state: ['all', 'open'] } as const;

const open = (address: string) =>
  renderHook(() => ({ list: useListFilters(CHOICES), address: useLocation() }), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>,
  });

describe('useListFilters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the filters from the address, and what the list does not know as not filtered', () => {
    const { result } = open('/risks?q=login&severity=high&state=nonsense');

    expect(result.current.list).toMatchObject({ search: 'login', filters: { severity: 'high', state: 'all' }, isNarrowed: true });
  });

  it('shows a choice at once, and writes it to the address a moment later', () => {
    const { result } = open('/risks?tab=open');
    act(() => result.current.list.setSearch('lo'));
    act(() => result.current.list.setSearch('login'));
    act(() => result.current.list.setFilter('severity', 'high'));

    expect(result.current.list).toMatchObject({ search: 'login', filters: { severity: 'high' } });
    expect(result.current.address.search).toBe('?tab=open');

    act(() => vi.advanceTimersByTime(300));
    expect(result.current.address.search).toBe('?tab=open&q=login&severity=high');
    expect(result.current.list).toMatchObject({ search: 'login', filters: { severity: 'high' } });
  });

  it('leaves nothing in the address when nothing is filtered', () => {
    const { result } = open('/risks?q=login&severity=high');
    act(() => result.current.list.clear());

    expect(result.current.list).toMatchObject({ search: '', filters: { severity: 'all' }, isNarrowed: false });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.address.search).toBe('');
  });

  it('finds a text whatever its case, and everything while nothing is searched for', () => {
    const { result } = open('/risks');
    expect(result.current.list.finds(null)).toBe(true);

    act(() => result.current.list.setSearch(' LOGIN '));
    expect(result.current.list.finds('Broken login', null)).toBe(true);
    expect(result.current.list.finds('Open port', undefined)).toBe(false);
  });

  it('remembers how the list was left, for the way back', () => {
    const { result } = open('/risks');
    act(() => result.current.list.setFilter('state', 'open'));
    expect(listAsLeft('/risks')).toBe('/risks?state=open');

    act(() => result.current.list.clear());
    expect(listAsLeft('/risks')).toBe('/risks');
    expect(listAsLeft('/never-opened')).toBe('/never-opened');
  });
});
