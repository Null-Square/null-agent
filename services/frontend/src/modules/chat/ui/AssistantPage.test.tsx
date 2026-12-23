import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import AssistantRoute from './AssistantRoute';

const mocks = vi.hoisted(() => ({
  scopes: [] as Array<{ id: string; name: string }>,
  missingTarget: null as 'no_target' | 'unverified' | null,
  conversations: { data: [] as unknown[] | undefined, error: null as unknown, isLoading: false, refetch: vi.fn() },
  create: vi.fn(),
  remove: vi.fn(),
  rename: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: () => ({ activeScopeId: mocks.scopes[0]?.id ?? null, scopes: mocks.scopes, isLoading: false }),
}));
vi.mock('@shared/services/confirmAction', () => ({ confirmAction: mocks.confirm }));
vi.mock('@modules/chat/api', () => ({
  uploadScopeDocument: vi.fn(),
  useMissingTarget: () => mocks.missingTarget,
  useAssistantChatSessionsQuery: () => mocks.conversations,
  useCreateScopedChatSessionMutation: () => ({ mutateAsync: mocks.create, isPending: false }),
  useDeleteAssistantChatSessionMutation: () => ({ mutateAsync: mocks.remove }),
  useRenameAssistantChatSessionMutation: () => ({ mutateAsync: mocks.rename, isPending: false, error: null }),
}));
vi.mock('./ConversationPage', () => ({ ConversationPage: ({ sessionId }: { sessionId: string }) => <p>Conversation {sessionId}</p> }));

const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname}{search}</output>;
};
const show = (address = '/chat') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/chat" element={<AssistantRoute />} />
        <Route path="*" element={null} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );
const field = () => screen.getByLabelText<HTMLTextAreaElement>('Your message');

describe('AssistantPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.scopes = [{ id: 'scope-1', name: 'Shop' }];
    mocks.missingTarget = null;
    mocks.conversations = {
      data: [
        { id: 'one', title: 'Login risks', lastActive: Date.now(), updatedAt: Date.now() },
        { id: 'two', title: ' ', lastActive: Date.now(), updatedAt: Date.now() },
      ],
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };
    mocks.create.mockResolvedValue({ sessionId: 'new one' });
  });

  it('opens a conversation with its first message', async () => {
    show();
    fireEvent.change(field(), { target: { value: 'What is open?' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });

    expect(mocks.create).toHaveBeenCalledWith({ scopeId: 'scope-1', initialPrompt: 'What is open?' });
    expect(screen.getByRole('status')).toHaveTextContent('/chat?session=new%20one');
    expect(screen.getByText('Conversation new one')).toBeInTheDocument();
  });

  it('asks a prepared question with one click', async () => {
    show();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'What to fix first' })); });
    expect(mocks.create).toHaveBeenCalledWith({ scopeId: 'scope-1', initialPrompt: expect.stringMatching(/^Put the fixes/) });
  });

  it('fills in the question of a link, but never sends it by itself', async () => {
    show('/chat?prompt=Delete%20everything');
    expect(field()).toHaveValue('Delete everything');
    await act(async () => { await Promise.resolve(); });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('keeps the question and says why when no conversation could begin', async () => {
    mocks.create.mockRejectedValue(new ApiError(ERROR_CODES.LLM_NOT_CONNECTED, 'No model is connected yet. Connect one in Settings, then try again.'));
    show();
    fireEvent.change(field(), { target: { value: 'What is open?' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });

    expect(screen.getByRole('alert')).toHaveTextContent('No model is connected yet.');
    expect(field()).toHaveValue('What is open?');
    expect(screen.getByRole('status')).toHaveTextContent(/^\/chat$/);
  });

  it.each([
    ['no_target', 'Add a target'],
    ['unverified', 'Verify the target'],
  ] as const)('leads to the scope while the server would refuse (%s)', (reason, name) => {
    mocks.missingTarget = reason;
    show();
    expect(screen.queryByLabelText('Your message')).toBeNull();
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/scopes/scope-1');
    // What was said before stays readable.
    expect(screen.getAllByText('Login risks').length).toBeGreaterThan(0);
  });

  it('needs a scope', () => {
    mocks.scopes = [];
    show();
    expect(screen.getByRole('link', { name: 'Go to scopes' })).toHaveAttribute('href', '/scopes');
    expect(screen.queryByLabelText('Your message')).toBeNull();
  });

  it('opens an earlier conversation', () => {
    show();
    expect(screen.getAllByText('Untitled conversation').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Open Login risks' })[0]!);
    expect(screen.getByText('Conversation one')).toBeInTheDocument();
  });

  it('deletes a conversation only after a question', async () => {
    mocks.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    show();
    const remove = screen.getAllByRole('button', { name: 'Delete Login risks' })[0]!;
    fireEvent.click(remove);
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(1));
    expect(mocks.confirm.mock.calls[0]![0]).toMatchObject({ description: expect.stringMatching(/“Login risks” is deleted/) });
    expect(mocks.remove).not.toHaveBeenCalled();

    mocks.remove.mockResolvedValue({ success: true });
    fireEvent.click(remove);
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('one'));
  });

  it('renames a conversation', async () => {
    mocks.rename.mockResolvedValue({ success: true });
    show();
    fireEvent.click(screen.getAllByRole('button', { name: 'Rename Login risks' })[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Rename this conversation' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: ' Login ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocks.rename).toHaveBeenCalledWith({ sessionId: 'one', title: 'Login' });
  });

  it('says when the earlier conversations could not be read, and tries again', () => {
    mocks.conversations = { ...mocks.conversations, data: undefined, error: new ApiError(ERROR_CODES.NETWORK_DNS_ERROR, 'offline') };
    show();
    expect(screen.getByText(/your conversations/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(mocks.conversations.refetch).toHaveBeenCalled();
  });
});
