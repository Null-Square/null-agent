import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { ConversationPage } from './ConversationPage';

const mocks = vi.hoisted(() => ({
  chat: {} as Record<string, unknown>,
  query: {} as Record<string, unknown>,
  scope: { activeScopeId: 'scope-1' as string | null },
  missingTarget: null as 'no_target' | 'unverified' | null,
  provider: vi.fn(),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: () => ({ activeScopeId: mocks.scope.activeScopeId, scopes: [{ id: 'scope-1', name: 'Shop' }, { id: 'scope-2', name: 'Bank' }] }),
}));
vi.mock('@modules/chat/api', () => ({
  uploadScopeDocument: vi.fn(),
  useMissingTarget: () => mocks.missingTarget,
  useAssistantChatSessionsQuery: () => ({ data: [{ id: 'one', title: 'Named after its question' }] }),
}));
vi.mock('@modules/chat/hooks/useConversations', () => ({ useDeleteConversation: () => vi.fn() }));
vi.mock('@modules/sessions', async () => ({
  ...(await vi.importActual<typeof import('@modules/sessions/lib/sessionStateUtils')>('@modules/sessions/lib/sessionStateUtils')),
  useSessionDetailsQuery: () => mocks.query,
}));
vi.mock('@modules/chat/model/AIChatContext', () => ({
  default: ({ children, ...props }: { children: React.ReactNode }) => {
    mocks.provider(props);
    return <>{children}</>;
  },
  useAIChat: () => mocks.chat,
}));
vi.mock('./ChatStreamTerminal', () => ({ default: () => <div data-testid="messages" /> }));

const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname}{search}</output>;
};
const page = () => (
  <MemoryRouter initialEntries={['/chat?session=one']}>
    <Routes>
      <Route path="/chat" element={<ConversationPage sessionId="one" />} />
      <Route path="*" element={null} />
    </Routes>
    <Address />
  </MemoryRouter>
);
const say = (fields: Record<string, unknown>) => {
  mocks.chat = {
    isLoading: false, isAborting: false, pendingApproval: null, desiredExecution: 'running', condition: 'idle',
    sendPrompt: vi.fn().mockResolvedValue(undefined), abortTurn: vi.fn().mockResolvedValue(undefined), ...fields,
  };
};
const open = (session: Record<string, unknown>) => {
  mocks.query = { data: { id: 'one', scopeId: 'scope-1', title: null, messages: [], ...session }, isLoading: false, error: null };
};
const field = () => screen.getByLabelText<HTMLTextAreaElement>('Your message');

describe('ConversationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.scope.activeScopeId = 'scope-1';
    mocks.missingTarget = null;
    say({});
    open({ title: 'Login risks' });
  });

  it('names the conversation and its scope, and sends a message', async () => {
    render(page());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Login risks');
    expect(screen.getByText('Shop')).toBeInTheDocument();
    expect(mocks.provider).toHaveBeenCalledWith({ sessionId: 'one', syncSessionList: false });

    fireEvent.change(field(), { target: { value: 'And the checkout?' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
    expect(mocks.chat.sendPrompt).toHaveBeenCalledWith('And the checkout?');
  });

  it('uses the name of the list for one that nobody has named', () => {
    open({ messages: [{ role: 'user', content: 'First question' }] });
    render(page());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Named after its question');
  });

  it('shows a refusal beside the message, which is not lost', async () => {
    say({ sendPrompt: vi.fn().mockRejectedValue(new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'The agent is working. Stop it first, then write to it.')) });
    render(page());
    fireEvent.change(field(), { target: { value: 'Wait' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });

    expect(screen.getByRole('alert')).toHaveTextContent('Stop it first');
    expect(field()).toHaveValue('Wait');
  });

  it.each([{ condition: 'executing' }, { condition: 'recovering' }, { isLoading: true }])('can stop the assistant while it works (%o)', (fields) => {
    say(fields);
    render(page());
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(mocks.chat.abortTurn).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });

  it.each([
    [{ desiredExecution: 'stopped' }, 'Stopped. Write a message to go on.', true],
    [{ condition: 'waiting_credits' }, 'Waiting for model credit. It goes on by itself.', false],
    [{ condition: 'waiting_prerequisite', conditionReason: 'awaiting_user' }, 'The model provider does not know this model. Write a message to try again.', true],
  ])('says how it stands (%o)', (fields, text, canSend) => {
    open({ title: 'Login risks', blocked_meta: { userMessage: 'The model provider does not know this model.' } });
    say(fields);
    render(page());
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: 'Go on' } });
    expect(screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled')).toBe(!canSend);
  });

  it('puts a change to approve above the place to write', () => {
    say({ condition: 'waiting_approval', pendingApproval: { actionId: 'a', tool: 'add_scope_target', args: { value: 'shop.test' } } });
    render(page());
    expect(screen.getByRole('region', { name: 'The assistant asks for your approval' })).toHaveTextContent('shop.test');
    expect(screen.getByText(/when you have approved or denied/)).toBeInTheDocument();
  });

  it('leads to the scope when nothing is verified any more', () => {
    mocks.missingTarget = 'unverified';
    render(page());
    expect(screen.getByRole('link', { name: 'Verify the target' })).toHaveAttribute('href', '/scopes/scope-1');
    expect(screen.queryByLabelText('Your message')).toBeNull();
    expect(screen.getByTestId('messages')).toBeInTheDocument();
  });

  it('shows the agent of an assessment where the assessment is', () => {
    open({ runId: 'run-7' });
    render(page());
    expect(screen.getByRole('status')).toHaveTextContent('/runs/run-7/workbench?session=one');
  });

  it('goes back to the list when another scope is chosen', () => {
    const { rerender } = render(page());
    expect(screen.getByRole('status')).toHaveTextContent('/chat?session=one');
    mocks.scope.activeScopeId = 'scope-2';
    rerender(page());
    expect(screen.getByRole('status')).toHaveTextContent(/^\/chat$/);
  });

  it('says that a conversation does not exist', () => {
    mocks.query = { data: undefined, isLoading: false, isError: true, error: new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'Not found'), refetch: vi.fn() };
    render(page());
    expect(screen.queryByLabelText('Your message')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /assistant/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/^\/chat$/);
  });
});
