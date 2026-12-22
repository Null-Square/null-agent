import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import type { WorkerTaskRecord } from '@/types/chat';
import type { RunAgent } from '../../lib/agents';
import { AgentsTab } from './AgentsTab';

const fetchSessionMessages = vi.hoisted(() => vi.fn());
vi.mock('@modules/sessions/api/sessions', () => ({ fetchSessionMessages }));

const lead: RunAgent = {
  id: 'recon', sessionId: 'recon', name: 'Lead agent', note: 'Finds hosts, services and addresses', phase: 'Recon',
  state: { label: 'Completed', tone: 'success' }, isWorking: false, took: '13 minutes', record: null,
};
const helper: RunAgent = {
  id: 'task-1', sessionId: 'helper-1', name: 'Look for GraphQL queries', note: 'Enumeration: The scan broke off.', phase: 'Recon',
  state: { label: 'Failed', tone: 'destructive' }, isWorking: false, took: '12 minutes',
  record: {
    taskId: 'task-1', workerSessionId: 'helper-1', parentSessionId: 'recon', workerType: 'enumeration_worker', status: 'failed',
    task: 'Look for GraphQL queries', reason: 'Can run next to the main work.', summary: 'There is *no* endpoint.', lastError: 'The scan broke off.',
  } as WorkerTaskRecord,
};
const page = (olderCursor: string | undefined, ...texts: string[]) => ({
  olderCursor,
  messages: texts.map((content, index) => ({ id: content, role: 'assistant', content, timestamp: index, createdAt: `2026-04-02T10:0${index}:00.000Z` })),
});

const show = (agents = [lead, helper]) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><AgentsTab agents={agents} /></MemoryRouter>
  </QueryClientProvider>,
);
const open = (name: RegExp) => fireEvent.click(screen.getAllByRole('button', { name })[0]!);

describe('AgentsTab', () => {
  beforeEach(() => {
    fetchSessionMessages.mockReset().mockResolvedValue(page(undefined, 'I read the bundle.'));
  });

  it('lists every agent with its phase, how long it took and how it went', () => {
    show();

    expect(screen.getAllByText('Lead agent').length).toBeGreaterThan(0);
    expect(screen.getByText('Finds hosts, services and addresses')).toBeInTheDocument();
    expect(screen.getAllByText('Recon').length).toBeGreaterThan(0);
    expect(screen.getAllByText('13 minutes').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Failed').length).toBeGreaterThan(0);
  });

  it('opens a helper: its task, why it was started, what it reported and what went wrong', async () => {
    show();
    open(/Look for GraphQL queries, Recon/);

    const dialog = await screen.findByRole('dialog', { name: 'Helper: Enumeration' });
    expect(within(dialog).getByText('Can run next to the main work.')).toBeInTheDocument();
    expect(within(dialog).getByText('no').tagName).toBe('EM');
    expect(within(dialog).getByText('The scan broke off.')).toBeInTheDocument();
    expect(await within(dialog).findByText('I read the bundle.')).toBeInTheDocument();
    expect(fetchSessionMessages).toHaveBeenCalledWith('helper-1', undefined);
  });

  it('opens the lead of a phase with nothing but what it did', async () => {
    show();
    open(/Lead agent, Recon/);

    const dialog = await screen.findByRole('dialog', { name: 'Lead agent: Recon' });
    expect(within(dialog).queryByText('What it reported')).toBeNull();
    await waitFor(() => expect(fetchSessionMessages).toHaveBeenCalledWith('recon', undefined));
  });

  it('starts with the latest steps and fetches earlier ones on request', async () => {
    fetchSessionMessages.mockImplementation(async (_id: string, cursor?: string) => (cursor ? page(undefined, 'First step.') : page('older', 'Latest step.')));
    show();
    open(/Lead agent/);

    fireEvent.click(await screen.findByRole('button', { name: 'Show earlier steps' }));

    expect(await screen.findByText('First step.')).toBeInTheDocument();
    expect(fetchSessionMessages).toHaveBeenLastCalledWith('recon', 'older');
    expect(screen.getByText('Latest step.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show earlier steps' })).toBeNull();
  });

  it('says so when the steps cannot be read, and when there are none', async () => {
    fetchSessionMessages.mockRejectedValueOnce(new ApiError(ERROR_CODES.NETWORK_DNS_ERROR, 'The server does not answer.'));
    const { unmount } = show();
    open(/Lead agent/);
    expect(await screen.findByText('Could not load what this agent did.')).toBeInTheDocument();
    unmount();

    fetchSessionMessages.mockResolvedValue(page(undefined));
    show();
    open(/Lead agent/);
    expect(await screen.findByText('Nothing was written down')).toBeInTheDocument();
  });
});
