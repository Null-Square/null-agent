import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/test/utils';
import type { ChatSessionMeta } from '@/types/chat';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { useSessionLifecycle } from './useSessionLifecycle';

const request = vi.hoisted(() => vi.fn());
vi.mock('@shared/api', () => ({ authenticatedFetch: request }));

const params = () => ({
  currentSessionId: 'session-1',
  dispatch: vi.fn(),
  connectStream: vi.fn(),
  isAborting: false,
  addMessage: vi.fn(() => 'message-1'),
  pendingUserMessagesRef: { current: [] as Array<{ tempId: string; content: string }> },
  pushToast: vi.fn(),
  generateId: () => 'message-1',
});

const start = (overrides: Partial<ReturnType<typeof params>> = {}) => {
  const given = { ...params(), ...overrides };
  const { Wrapper, queryClient } = renderWithClient();
  const session = { id: 'session-1', desiredExecution: 'stopped', condition: 'idle', status: 'paused', blocked_reason: 'user_paused' };
  queryClient.setQueryData(['ai-agent-session', 'session-1'], session);
  queryClient.setQueryData(['ai-agent-sessions'], [session, { id: 'another', status: 'idle' }]);
  const { result } = renderHook(() => useSessionLifecycle(given), { wrapper: Wrapper });
  return {
    ...given,
    result,
    session: () => queryClient.getQueryData<ChatSessionMeta>(['ai-agent-session', 'session-1']),
    list: () => queryClient.getQueryData<ChatSessionMeta[]>(['ai-agent-sessions']),
    dispatched: () => given.dispatch.mock.calls.map(([action]) => action as { type: string; payload?: unknown }),
  };
};

describe('useSessionLifecycle', () => {
  beforeEach(() => {
    request.mockReset();
  });

  describe('sendPrompt', () => {
    it('shows the message at once, sends it, and takes over how the session stands', async () => {
      request.mockResolvedValue({ desiredExecution: 'running', condition: 'recovering', blocked_reason: null });
      const chat = start();

      await act(() => chat.result.current.sendPrompt('  Look at /login  '));

      expect(chat.connectStream).toHaveBeenCalledWith('session-1');
      expect(chat.addMessage).toHaveBeenCalledWith(expect.objectContaining({ role: 'user', content: 'Look at /login', status: 'sending' }));
      expect(request).toHaveBeenCalledWith('/api/ai-agent/sessions/session-1/message', {
        method: 'POST',
        body: JSON.stringify({ text: 'Look at /login' }),
      });
      expect(chat.pendingUserMessagesRef.current).toEqual([]);
      expect(chat.session()).toMatchObject({ desiredExecution: 'running', condition: 'recovering', status: 'running', blocked_reason: null });
      expect(chat.list()).toEqual([
        expect.objectContaining({ id: 'session-1', status: 'running' }),
        { id: 'another', status: 'idle' },
      ]);
    });

    it('takes the message back and passes the refusal on when the server does not accept it', async () => {
      const refusal = new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'The agent is working. Stop it first, then write to it.');
      request.mockRejectedValue(refusal);
      const chat = start();

      const failure = await act(() => chat.result.current.sendPrompt('Look again').then(() => null, (error: unknown) => error));

      expect(failure).toBe(refusal);
      expect(chat.pendingUserMessagesRef.current).toEqual([]);
      expect(chat.dispatched()).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'messages/remove' }),
        expect.objectContaining({ payload: false }),
      ]));
      expect(chat.session()).toMatchObject({ desiredExecution: 'stopped' });
      // The one who writes shows it beside the text. A second message somewhere else would only repeat it.
      expect(chat.pushToast).not.toHaveBeenCalled();
    });

    it('sends nothing without a text or without a session', async () => {
      const chat = start();
      const without = start({ currentSessionId: '' });
      await act(() => chat.result.current.sendPrompt('   '));
      await act(() => without.result.current.sendPrompt('Hello'));

      expect(request).not.toHaveBeenCalled();
      expect(chat.addMessage).not.toHaveBeenCalled();
    });
  });

  describe('abortTurn', () => {
    it('stops the agent and takes over how the session stands', async () => {
      request.mockResolvedValue({ desiredExecution: 'stopped', condition: 'idle', blocked_reason: 'user_paused' });
      const chat = start();

      await act(() => chat.result.current.abortTurn());

      expect(request).toHaveBeenCalledWith('/api/ai-agent/sessions/session-1/stop', { method: 'POST' });
      expect(chat.session()).toMatchObject({ desiredExecution: 'stopped', status: 'paused', pause_reason: 'manual' });
      expect(chat.pushToast).not.toHaveBeenCalled();
    });

    it('says when the agent could not be stopped', async () => {
      request.mockRejectedValue(new ApiError(ERROR_CODES.NETWORK_DNS_ERROR, 'offline'));
      const chat = start();

      await act(() => chat.result.current.abortTurn());

      expect(chat.pushToast).toHaveBeenCalledWith(expect.stringMatching(/^Could not stop the agent\. ./));
    });

    it('asks only once', async () => {
      const chat = start({ isAborting: true });
      await act(() => chat.result.current.abortTurn());
      expect(request).not.toHaveBeenCalled();
    });
  });
});
