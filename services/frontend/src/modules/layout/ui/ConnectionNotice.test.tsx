import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverFetch } from '@shared/lib/serverReachability';
import { ConnectionNotice } from './ConnectionNotice';

const setServer = async (up: boolean) => {
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (!up) throw new TypeError('Failed to fetch');
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  }));
  await act(async () => { await serverFetch('/api/x').catch(() => undefined); });
};

describe('ConnectionNotice', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows one line while the server is gone, asks again, and refreshes the page when it is back', async () => {
    const client = new QueryClient();
    const refetch = vi.spyOn(client, 'refetchQueries').mockResolvedValue();
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    render(<QueryClientProvider client={client}><ConnectionNotice /></QueryClientProvider>);
    expect(screen.queryByRole('status')).toBeNull();

    await setServer(false);
    expect(screen.getByRole('status')).toHaveTextContent('Null AI is not answering.');
    act(() => { vi.advanceTimersByTime(4_000); });
    expect(refetch).toHaveBeenCalledWith({ queryKey: ['scopes'], type: 'active' });
    expect(invalidate).not.toHaveBeenCalled();

    await setServer(true);
    expect(screen.queryByRole('status')).toBeNull();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});
