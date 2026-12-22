import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Run, RunPhaseSessionEntry } from '@/modules/security-ops/types';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import WorkbenchPage from './WorkbenchPage';

const mocks = vi.hoisted(() => ({
  runQuery: vi.fn(),
  phasesQuery: vi.fn(),
  sessions: {} as Record<string, unknown>,
  chat: {} as Record<string, unknown>,
  provider: vi.fn(),
  control: vi.fn(),
  transcript: vi.fn(),
}));

vi.mock('@/modules/security-ops/api', () => ({ useRunDetailQuery: mocks.runQuery, useRunPhasesQuery: mocks.phasesQuery }));
vi.mock('@modules/sessions', () => ({
  useSessionDetailsQuery: (id: string) => ({ data: mocks.sessions[id] }),
  SessionControl: (props: Record<string, unknown>) => {
    mocks.control(props);
    return <button type="button">Control</button>;
  },
}));
vi.mock('@modules/chat', async () => ({
  ChangeRequest: (await vi.importActual<typeof import('@modules/chat/ui/ChangeRequest')>('@modules/chat/ui/ChangeRequest')).ChangeRequest,
  ChatComposer: (await vi.importActual<typeof import('@modules/chat/ui/ChatComposer')>('@modules/chat/ui/ChatComposer')).ChatComposer,
  ChatStreamTerminal: ({ emptyStateDescription }: { emptyStateDescription: string }) => <p>{emptyStateDescription}</p>,
}));
vi.mock('@modules/chat/api', () => ({ uploadScopeDocument: vi.fn() }));
vi.mock('@modules/chat/model/AIChatContext', () => ({
  default: ({ children, ...props }: { children: React.ReactNode }) => {
    mocks.provider(props);
    return <>{children}</>;
  },
  useAIChat: () => mocks.chat,
}));
vi.mock('./components/AgentTranscript', () => ({
  AgentTranscript: (props: Record<string, unknown>) => {
    mocks.transcript(props);
    return <p>Steps of {String(props.sessionId)}</p>;
  },
}));

const run = (fields: Partial<Run> = {}): Run => ({
  id: 'run-1', title: 'Shop, quarterly', status: 'running', pauseReason: null, interactionType: 'none', goal: 'Assess the shop',
  scopeId: 'scope-1', plan: '# Plan', executionTarget: 'cloud', runnerName: null,
  sessionId: 'enumeration', activeSessionId: 'enumeration', plannerSessionId: 'planner', executorSessionId: 'enumeration',
  ...fields,
} as Run);
const phase = (id: string, label: string, status: string, fields: Partial<RunPhaseSessionEntry> = {}): RunPhaseSessionEntry =>
  ({ id, phase: label.toLowerCase(), label, status, sessionId: id, ...fields } as RunPhaseSessionEntry);
const PHASES = [
  phase('recon', 'Recon', 'completed'),
  phase('enumeration', 'Enumeration', 'running'),
  phase('validation', 'Validation', 'pending', { sessionId: null }),
];

const given = ({ run: fields = {}, phases = PHASES }: { run?: Partial<Run>; phases?: RunPhaseSessionEntry[] } = {}) => {
  mocks.runQuery.mockReturnValue({ data: run(fields), isLoading: false });
  mocks.phasesQuery.mockReturnValue({ data: phases, isLoading: false });
};
const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname}{search}</output>;
};
const page = (address = '/runs/run-1/workbench') => (
  <MemoryRouter initialEntries={[address]}>
    <Routes>
      <Route path="/runs/:id/workbench" element={<WorkbenchPage />} />
      <Route path="*" element={null} />
    </Routes>
    <Address />
  </MemoryRouter>
);
const shown = () => (mocks.provider.mock.lastCall?.[0] as { sessionId: string }).sessionId;
const address = () => document.querySelector('output')?.textContent;
const phaseTab = (name: RegExp) => within(screen.getByRole('tablist', { name: 'Phases' })).getByRole('tab', { name });

describe('WorkbenchPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    given();
    mocks.sessions = { enumeration: { id: 'enumeration', desiredExecution: 'running', condition: 'executing' } };
    mocks.chat = {
      plan: [], toolStreams: {}, config: { usage: { tokensUsed: 34_000, contextWindow: 100_000 } }, pendingApproval: null,
      sendPrompt: vi.fn().mockResolvedValue(undefined), approvePendingAction: vi.fn(), denyPendingAction: vi.fn(),
    };
  });

  it('shows the agent at work, live, with how it stands', () => {
    render(page());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shop, quarterly');
    expect(mocks.provider).toHaveBeenLastCalledWith({
      sessionId: 'enumeration', runStatus: 'running', readOnlySession: false, syncSessionList: false,
    });
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(screen.getByText('On this computer')).toBeInTheDocument();
    expect(screen.getByText('Memory 34% full')).toBeInTheDocument();
    expect(mocks.control).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'enumeration', size: 'sm' }));
    expect(screen.getByRole('log', { name: /Commands of the agent/ })).toBeInTheDocument();
    // It works, so there is nothing to answer.
    expect(screen.queryByLabelText('Your message')).toBeNull();
  });

  it('follows the agents from phase to phase until the reader chooses one', () => {
    const { rerender } = render(page());
    expect(phaseTab(/Enumeration/)).toHaveAttribute('aria-selected', 'true');
    // Nothing goes into the address that would hold the page there.
    expect(address()).toBe('/runs/run-1/workbench');

    given({
      run: { sessionId: 'validation', activeSessionId: 'validation', executorSessionId: 'validation' },
      phases: [PHASES[0]!, phase('enumeration', 'Enumeration', 'completed'), phase('validation', 'Validation', 'running')],
    });
    rerender(page());
    expect(shown()).toBe('validation');
    expect(phaseTab(/Validation/)).toHaveAttribute('aria-selected', 'true');
  });

  it('shows an earlier phase as it was, and leads back to the agent at work', () => {
    render(page());
    expect(phaseTab(/Done.*Recon/)).toBeInTheDocument();
    expect(phaseTab(/Validation/)).toBeDisabled();
    fireEvent.click(phaseTab(/Recon/));

    expect(address()).toBe('/runs/run-1/workbench?session=recon');
    expect(mocks.provider).toHaveBeenLastCalledWith(expect.objectContaining({ sessionId: 'recon', readOnlySession: true }));
    expect(screen.getByText('The agent of this phase is done. The assessment has moved on.')).toBeInTheDocument();
    expect(mocks.transcript).toHaveBeenLastCalledWith({ sessionId: 'recon', isWorking: false, only: 'steps' });
    expect(screen.queryByRole('button', { name: 'Control' })).toBeNull();
    expect(screen.queryByText(/^Memory/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Go to Enumeration' }));
    expect(address()).toBe('/runs/run-1/workbench');
    expect(shown()).toBe('enumeration');
  });

  it('says that another agent has taken over an attempt that broke off', () => {
    given({ phases: [phase('broken', 'Enumeration', 'failed'), phase('enumeration', 'Enumeration', 'running')] });
    render(page('/runs/run-1/workbench?session=broken'));

    expect(screen.getByText('This attempt at the phase is over. Another agent works on it now.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to Enumeration, attempt 2' })).toBeInTheDocument();
  });

  it('ignores a conversation in the address that does not belong to the assessment', () => {
    render(page('/runs/run-1/workbench?session=of-somebody-else'));
    expect(shown()).toBe('enumeration');
  });

  describe('writing to the agent', () => {
    const composer = () => screen.queryByLabelText('Your message');

    it.each([
      ['was stopped', { desiredExecution: 'stopped', condition: 'idle', blocked_reason: 'user_paused' }],
      ['needs a person', { desiredExecution: 'running', condition: 'waiting_prerequisite', conditionReason: 'awaiting_user' }],
    ])('is possible when it %s', async (_, session) => {
      mocks.sessions.enumeration = { id: 'enumeration', ...session };
      render(page());
      fireEvent.change(composer()!, { target: { value: 'Leave out /pay' } });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
      expect(mocks.chat.sendPrompt).toHaveBeenCalledWith('Leave out /pay');
    });

    it('shows a refusal beside the message', async () => {
      mocks.sessions.enumeration = { id: 'enumeration', desiredExecution: 'stopped', condition: 'idle' };
      mocks.chat.sendPrompt = vi.fn().mockRejectedValue(
        new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'This attempt at the phase is over. Write to the agent that works on it now.'),
      );
      render(page());
      fireEvent.change(composer()!, { target: { value: 'Go on' } });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
      expect(screen.getByRole('alert')).toHaveTextContent('This attempt at the phase is over.');
      expect(composer()).toHaveValue('Go on');
    });

    it('is not possible once the assessment is over, or while another agent has the work', () => {
      const stopped = { desiredExecution: 'stopped', condition: 'idle' };
      mocks.sessions = { enumeration: { id: 'enumeration', ...stopped }, recon: { id: 'recon', ...stopped } };
      given({ run: { status: 'cancelled' } });
      const { unmount } = render(page());
      expect(composer()).toBeNull();
      expect(screen.queryByRole('button', { name: 'Control' })).toBeNull();
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
      unmount();

      given();
      render(page('/runs/run-1/workbench?session=recon'));
      expect(composer()).toBeNull();
    });
  });

  it('says what keeps the agent from going on', () => {
    given({ run: { status: 'paused', pauseReason: 'credits' } });
    mocks.sessions.enumeration = { id: 'enumeration', desiredExecution: 'running', condition: 'waiting_credits' };
    render(page());
    expect(screen.getByText('Your model has no credit left.')).toBeInTheDocument();
    expect(screen.getByText('Waiting for model credit')).toBeInTheDocument();
  });

  it('leads to the plan that waits for approval', () => {
    given({
      run: { status: 'paused', pauseReason: 'approval', awaitingPlanApproval: true, executorSessionId: null, sessionId: 'planner', activeSessionId: 'planner' },
      phases: [],
    });
    render(page());
    expect(phaseTab(/Done.*Planning/)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Read the plan' }));
    expect(address()).toBe('/runs/run-1?tab=plan');
  });

  it('puts a request of the agent under the conversation', () => {
    mocks.chat.pendingApproval = { actionId: 'action-1', tool: 'http_request', args: { url: 'https://shop.test' }, preview: null, reason: null };
    render(page());
    expect(screen.getByRole('region', { name: 'The agent asks for your approval' })).toHaveTextContent('https://shop.test');
  });

  it('shows what was run and how far the plan is', () => {
    mocks.chat.toolStreams = {
      shell_run: { name: 'shell_run', command: 'nmap shop.test', chunks: ['80/tcp open\n'], status: 'completed', lastUpdated: 1, result: { data: { exitCode: 3 } } },
    };
    mocks.chat.plan = [
      { id: '1', title: 'Find the hosts', status: 'completed' },
      { id: '2', title: 'Look at the login', status: 'blocked', blockedReason: 'Needs an account' },
    ];
    render(page());

    const console = screen.getByRole('region', { name: 'Console' });
    expect(within(console).getByText('nmap shop.test')).toBeInTheDocument();
    expect(within(console).getByText('80/tcp open')).toBeInTheDocument();
    expect(within(console).getByText('Ended with code 3.')).toBeInTheDocument();
    const plan = screen.getByRole('region', { name: 'Plan' });
    expect(plan).toHaveTextContent('1 of 2 steps done');
    expect(within(plan).getByText('Needs an account')).toBeInTheDocument();
  });

  it('has something to say when no agent has started', () => {
    given({ run: { status: 'queued', sessionId: null, activeSessionId: null, plannerSessionId: null, executorSessionId: null }, phases: [] });
    const { unmount } = render(page());
    expect(screen.getByText(/The agent has not started on this assessment yet/)).toBeInTheDocument();
    unmount();

    given({ run: { status: 'failed', sessionId: null, activeSessionId: null, plannerSessionId: null, executorSessionId: null }, phases: [] });
    render(page());
    expect(screen.getByText(/ended before its agent started working/)).toBeInTheDocument();
  });

  it('keeps itself up to date until the assessment is over', () => {
    render(page());
    const { refetchInterval } = mocks.runQuery.mock.calls[0]![1] as { refetchInterval: (query: unknown) => number | false };
    expect(refetchInterval({ state: { data: { status: 'running' } } })).toBe(5_000);
    expect(refetchInterval({ state: { data: { status: 'completed' } } })).toBe(false);
    expect(mocks.phasesQuery).toHaveBeenLastCalledWith('run-1', { enabled: true, refetchInterval: 5_000 });
  });
});
