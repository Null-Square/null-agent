import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRunActivityQuery } from '@/modules/security-ops/api';
import type { RunActivitySummary, RunPhaseTimelineEntry } from '@/modules/security-ops/types';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { ActivityTab } from './ActivityTab';

vi.mock('@/modules/security-ops/api', () => ({ useRunActivityQuery: vi.fn() }));
const useActivity = vi.mocked(useRunActivityQuery);

const items = (counts: Record<string, number>) => Object.entries(counts).map(([key, count]) => ({ key, label: key, count, percentage: 0 }));
const phase = (label: string, status: RunPhaseTimelineEntry['status'], more: Partial<RunPhaseTimelineEntry> = {}): RunPhaseTimelineEntry => ({
  phase: 'recon', label, ordinal: label.length, status, startedAt: null, completedAt: null, durationMs: null, ...more,
});

const NOTHING: RunActivitySummary = {
  totals: { requests: 0, uniqueHosts: 0, uniqueEndpoints: 0, failures: 0, blockedActions: 0, averageDurationMs: null },
  distributions: { statusCodes: [], methods: [], responseTimes: [], contentTypes: [] },
  timeline: { buckets: [], hosts: [] },
  topEndpoints: [], topHosts: [], discoveries: [], authSurface: [], phases: [],
  securityHeaders: { totalEndpoints: 0, missingHeaders: [] },
  coverage: { source: 'action.summary', limitations: [] },
  generatedAt: '2026-04-02T10:06:00.000Z',
} as unknown as RunActivitySummary;

const FULL: RunActivitySummary = {
  ...NOTHING,
  totals: { ...NOTHING.totals, requests: 20, uniqueHosts: 2, uniqueEndpoints: 1, blockedActions: 3, averageDurationMs: 512 },
  distributions: { statusCodes: items({ '2xx': 15, '4xx': 5 }), methods: items({ GET: 20 }), responseTimes: [], contentTypes: [] },
  timeline: {
    hosts: ['api.shop.lab', 'shop.lab'],
    buckets: [[5, 3], [8, 4], [0, 0]].map(([api, shop], index) => ({
      ts: `2026-04-02T10:0${index}:00.000Z`,
      hosts: [{ host: 'api.shop.lab', count: api! }, { host: 'shop.lab', count: shop! }],
    })),
  },
  discoveries: [{ key: 'd1', category: 'open_folder', summary: 'A folder is open to everyone', ts: '2026-04-02T10:01:10.000Z' }],
  topEndpoints: [{ id: 'e1', host: 'api.shop.lab', path: '/api/users', requestCount: 9, failureCount: 0, methods: [{ method: 'GET', count: 9 }], statusBand: '2xx' }],
  phases: [
    phase('Recon', 'completed', { startedAt: '2026-04-02T10:00:00.000Z', completedAt: '2026-04-02T10:13:00.000Z' }),
    phase('Validation', 'failed', { validationProgress: { total: 5, completed: 2, pending: 3 } }),
    phase('Exploitation', 'skipped', { reason: 'no_same_run_validated_finding' }),
    phase('Report', 'pending'),
  ],
  securityHeaders: { totalEndpoints: 4, missingHeaders: [{ header: 'Content-Security-Policy', missingCount: 3 }] },
} as unknown as RunActivitySummary;

const show = (activity: RunActivitySummary, isSettled = true) => {
  useActivity.mockReturnValue({ data: activity, isError: false } as never);
  return render(<ActivityTab runId="run-1" isSettled={isSettled} />);
};

describe('ActivityTab', () => {
  beforeEach(() => { useActivity.mockReset(); });

  it('tells how each phase went, and why one was skipped', () => {
    show(FULL);

    expect(screen.getByText('Done, 13 minutes')).toBeInTheDocument();
    expect(screen.getByText('Stopped')).toBeInTheDocument();
    expect(screen.getByText('2 of 5 leads checked')).toBeInTheDocument();
    expect(screen.getByText('This assessment proved no risk that could be exploited.')).toBeInTheDocument();
    expect(screen.getByText('Not started')).toBeInTheDocument();
  });

  it('counts the requests and shows only the parts that have something in them', () => {
    show(FULL);

    const figure = (label: string) => screen.getByText(label).nextElementSibling;
    expect(figure('requests')).toHaveTextContent('20');
    expect(figure('hosts')).toHaveTextContent('2');
    expect(figure('address')).toHaveTextContent('1');
    expect(figure('held back')).toHaveTextContent('3');
    expect(figure('for an answer, on average')).toHaveTextContent('512 ms');
    expect(screen.getByText('A folder is open to everyone')).toBeInTheDocument();
    expect(screen.getByText('missing on 3 of 4 addresses')).toBeInTheDocument();
    expect(screen.queryByText('Response times')).toBeNull();
    expect(screen.queryByText('Refused without the right to see it')).toBeNull();
  });

  it('reads the chart out by keyboard', () => {
    show(FULL);
    const chart = screen.getByRole('slider', { name: 'Requests over time' });

    fireEvent.focus(chart);
    expect(chart).toHaveAttribute('aria-valuetext', expect.stringMatching(/^Around \d\d:00: api\.shop\.lab 5 requests, shop\.lab 3 requests$/));
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    expect(screen.getByTestId('requests-at')).toHaveTextContent('A folder is open to everyone');
    fireEvent.keyDown(chart, { key: 'End' });
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    expect(chart).toHaveAttribute('aria-valuenow', '2');
    expect(chart.getAttribute('aria-valuetext')).toMatch(/shop\.lab 0 requests$/);
    fireEvent.blur(chart);
    expect(screen.queryByTestId('requests-at')).toBeNull();
  });

  it('reads the chart out under the pointer', () => {
    show(FULL);
    const chart = screen.getByRole('slider');
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 400 } as DOMRect);

    fireEvent.pointerMove(chart, { clientX: 290 });
    expect(screen.getByTestId('requests-at')).toHaveTextContent(/8api\.shop\.lab4shop\.lab/);
    fireEvent.pointerLeave(chart);
    expect(screen.queryByTestId('requests-at')).toBeNull();
  });

  it('keeps asking while the assessment runs, and says when there is nothing', () => {
    const { rerender } = show(NOTHING, false);
    expect(useActivity).toHaveBeenLastCalledWith('run-1', { refetchInterval: 5_000 });
    expect(screen.getByText('No activity yet')).toBeInTheDocument();

    rerender(<ActivityTab runId="run-1" isSettled />);
    expect(useActivity).toHaveBeenLastCalledWith('run-1', { refetchInterval: false });
    expect(screen.getByText('No activity recorded')).toBeInTheDocument();
  });

  it('offers another try when the activity cannot be read', () => {
    const refetch = vi.fn();
    useActivity.mockReturnValue({ isError: true, error: new ApiError(ERROR_CODES.NETWORK_DNS_ERROR, 'The server does not answer.'), refetch } as never);
    render(<ActivityTab runId="run-1" isSettled />);

    expect(screen.getByText('Could not load the activity.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalled();
  });
});
