import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { AssistantButton, AssistantPanel } from './AssistantPanel';

const mocks = vi.hoisted(() => ({
  scopes: [] as Array<{ id: string; name: string }>,
  readiness: {} as Record<string, unknown>,
  missingTarget: null as 'no_target' | 'unverified' | null,
  conversations: [] as unknown[],
  create: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: () => ({ activeScopeId: mocks.scopes[0]?.id ?? null, scopes: mocks.scopes }),
}));
vi.mock('@modules/chat/api', () => ({
  uploadScopeDocument: vi.fn(),
  useMissingTarget: () => mocks.missingTarget,
  useSetupReadinessQuery: () => ({ data: mocks.readiness }),
  useAssistantChatSessionsQuery: () => ({ data: mocks.conversations, isLoading: false }),
  useCreateScopedChatSessionMutation: () => ({ mutateAsync: mocks.create, isPending: false }),
  useDeleteAssistantChatSessionMutation: () => ({ mutateAsync: vi.fn() }),
  useDismissSetupRecommendationMutation: () => ({ mutate: mocks.dismiss, isPending: false }),
}));

const verify = {
  id: 'verify_target', title: 'Verify the target', description: 'It is not verified yet.', status: 'required',
  prompt: 'Explain how to verify it', href: '/scopes/scope-1', priority: 90,
};
const automate = {
  id: 'create_automation', title: 'Run assessments regularly', description: 'Nothing runs by itself yet.', status: 'recommended',
  prompt: 'Suggest an automation', dismissible: true, stateSignature: 'signature', priority: 10,
};

const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname}{search}</output>;
};
function Shell() {
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  return (
    <>
      <AssistantButton placement="edge" onOpen={setOpener} />
      <AssistantPanel opener={opener} onClose={() => setOpener(null)} />
      <Address />
    </>
  );
}
const launcher = () => screen.getByRole('button', { name: /^Open the assistant/, hidden: true });
const open = () => {
  render(<MemoryRouter initialEntries={['/runs']}><Shell /></MemoryRouter>);
  fireEvent.click(launcher());
};
const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const address = () => document.querySelector('output')?.textContent;

describe('AssistantPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.scopes = [{ id: 'scope-1', name: 'Shop' }];
    mocks.readiness = { nextBestActions: [], recommendations: [] };
    mocks.missingTarget = null;
    mocks.conversations = [];
    mocks.create.mockResolvedValue({ sessionId: 'new' });
  });

  it('opens beside the page and gives the focus back to its button', async () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Assistant' })).toHaveTextContent('Shop');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await isClosed();
    expect(launcher()).toHaveFocus();
  });

  it('counts what it would suggest, each thing once', () => {
    mocks.readiness = { nextBestActions: [verify], recommendations: [automate, verify, { ...automate, id: 'review_scope' }] };
    render(<MemoryRouter><Shell /></MemoryRouter>);
    expect(launcher()).toHaveAccessibleName('Open the assistant, 2 suggestions');
  });

  it('starts a conversation with a message, and opens it', async () => {
    open();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'What is open?' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
    expect(mocks.create).toHaveBeenCalledWith({ scopeId: 'scope-1', initialPrompt: 'What is open?' });
    expect(address()).toBe('/chat?session=new');
    await isClosed();
  });

  it('stays open and says why when no conversation could begin', async () => {
    mocks.create.mockRejectedValue(new ApiError(ERROR_CODES.LLM_NOT_CONNECTED, 'No model is connected yet. Connect one in Settings, then try again.'));
    open();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Overview of this scope' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('No model is connected yet.');
    expect(address()).toBe('/runs');
  });

  it('asks about a suggestion with one click, and can put it away', async () => {
    mocks.readiness = { nextBestActions: [], recommendations: [automate] };
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss “Run assessments regularly”' }));
    expect(mocks.dismiss).toHaveBeenCalledWith({
      scopeId: 'scope-1', actionId: 'create_automation', stateSignature: 'signature', surface: 'assistant',
    });
    expect(mocks.create).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getByText('Run assessments regularly')); });
    expect(mocks.create).toHaveBeenCalledWith({ scopeId: 'scope-1', initialPrompt: 'Suggest an automation' });
  });

  it('says once that a target is missing, where a message would be written', async () => {
    mocks.readiness = { nextBestActions: [verify], recommendations: [automate] };
    mocks.missingTarget = 'unverified';
    open();
    expect(screen.queryByLabelText('Your message')).toBeNull();
    expect(screen.getAllByText('Verify the target')).toHaveLength(1);
    fireEvent.click(screen.getByRole('link', { name: 'Verify the target' }));
    expect(address()).toBe('/scopes/scope-1');
    await isClosed();
  });

  it('leads to an earlier conversation', async () => {
    mocks.conversations = [{ id: 'one two', title: 'Login risks', lastActive: Date.now(), updatedAt: Date.now() }];
    open();
    expect(screen.getByRole('link', { name: 'All conversations' })).toHaveAttribute('href', '/chat');
    fireEvent.click(screen.getByText('Login risks'));
    expect(address()).toBe('/chat?session=one%20two');
    await isClosed();
  });

  it('needs a scope', async () => {
    mocks.scopes = [];
    open();
    expect(screen.getByRole('dialog')).toHaveTextContent('No scope chosen');
    fireEvent.click(screen.getByRole('button', { name: 'Go to scopes' }));
    expect(address()).toBe('/scopes');
  });
});
