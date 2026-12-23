/* @vitest-environment jsdom */

import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchApi } from '@shared/api';
import { ScopeProvider, useScope } from './ScopeContext';

vi.mock('@shared/api', () => ({
  fetchApi: {
    get: vi.fn(),
  },
}));

const mockFetchScopes = vi.mocked(fetchApi.get);

const ScopeReader = () => {
  const { scopes, isLoading, activeScopeId } = useScope();
  return (
    <div>
      <span data-testid="active-scope">{activeScopeId ?? 'none'}</span>
      <span data-testid="scope-count">{scopes.length}</span>
      <span data-testid="scope-loading">{String(isLoading)}</span>
    </div>
  );
};

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('ScopeProvider', () => {
  beforeEach(() => {
    mockFetchScopes.mockReset();
    window.localStorage.clear();
  });

  it('does not request authenticated scopes when disabled', () => {
    const Wrapper = createWrapper();

    render(
      <Wrapper>
        <ScopeProvider enabled={false}>
          <ScopeReader />
        </ScopeProvider>
      </Wrapper>,
    );

    expect(screen.getByTestId('scope-count')).toHaveTextContent('0');
    expect(screen.getByTestId('scope-loading')).toHaveTextContent('false');
    expect(mockFetchScopes).not.toHaveBeenCalled();
  });

  it.each([
    ['the first scope in use', [{ id: 'scope-2' }], 'scope-2'],
    ['no scope when none is left', [], 'none'],
  ])('moves from an archived scope to %s', async (_name, scopes, expected) => {
    window.localStorage.setItem('nullsquare.activeScopeId', 'archived-scope');
    mockFetchScopes.mockResolvedValue({ data: scopes } as never);
    const Wrapper = createWrapper();

    render(
      <Wrapper>
        <ScopeProvider>
          <ScopeReader />
        </ScopeProvider>
      </Wrapper>,
    );

    await waitFor(() => expect(screen.getByTestId('active-scope')).toHaveTextContent(expected));
  });
});
