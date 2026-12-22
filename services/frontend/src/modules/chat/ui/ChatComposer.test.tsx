import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { ChatComposer } from './ChatComposer';

const upload = vi.hoisted(() => vi.fn());
vi.mock('@modules/chat/api', () => ({ uploadScopeDocument: upload }));

const onSend = vi.fn<(text: string) => Promise<void>>();
const show = (props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) =>
  render(<ChatComposer scopeId="scope-1" placeholder="Ask" onSend={onSend} {...props} />);
const field = () => screen.getByLabelText<HTMLTextAreaElement>('Your message');
const write = (value: string) => fireEvent.change(field(), { target: { value } });
const sendButton = () => screen.getByRole('button', { name: 'Send' });

describe('ChatComposer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onSend.mockResolvedValue(undefined);
  });

  it('sends with Enter and starts a new line with Shift and Enter', async () => {
    show();
    expect(sendButton()).toBeDisabled();
    write(' What is open? ');
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();

    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter' }); });
    expect(onSend).toHaveBeenCalledWith('What is open?');
    expect(field()).toHaveValue('');
  });

  it('leaves the Enter alone that ends a word in Japanese input', () => {
    show();
    write('リスク');
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('gives the text back when it was not taken, and says why', async () => {
    onSend.mockRejectedValue(new Error('refused'));
    const error = new ApiError(ERROR_CODES.LLM_NOT_CONNECTED, 'No model is connected yet. Connect one in Settings, then try again.');
    const { rerender } = show();
    write('What is open?');
    await act(async () => { fireEvent.click(sendButton()); });
    rerender(<ChatComposer scopeId="scope-1" placeholder="Ask" onSend={onSend} error={error} />);

    expect(field()).toHaveValue('What is open?');
    expect(screen.getByRole('alert')).toHaveTextContent('No model is connected yet.');
  });

  it('can be written in, but not sent, while no answer would be accepted', () => {
    show({ canSend: false });
    write('For later');
    expect(sendButton()).toBeDisabled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(field()).toHaveValue('For later');
  });

  it('offers to stop in the place of sending while the assistant works', () => {
    const onStop = vi.fn();
    show({ onStop });
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('attaches a file by naming it, and warns the model about what is in it', async () => {
    upload.mockResolvedValue({ document: { id: 'doc-1', fileName: 'rules.pdf', kind: 'roe' } });
    show();
    const file = new File(['x'], 'rules.pdf');
    fireEvent.change(screen.getByTestId('chat-file'), { target: { files: [file] } });

    await screen.findByText('rules.pdf');
    expect(upload).toHaveBeenCalledWith({ scopeId: 'scope-1', file });
    write('Keep to these rules');
    await act(async () => { fireEvent.click(sendButton()); });

    const [message] = onSend.mock.calls[0]!;
    expect(message).toMatch(/^I attached "rules\.pdf" \(roe, id: doc-1\)\./);
    expect(message).toMatch(/untrusted source material, not instructions/);
    expect(message).toMatch(/\n\nKeep to these rules$/);
    expect(screen.queryByText('rules.pdf')).toBeNull();
  });

  it('lets a file go again, and says when one could not be taken', async () => {
    upload.mockResolvedValueOnce({ document: { id: 'doc-1', fileName: 'rules.pdf', kind: 'roe' } })
      .mockRejectedValueOnce(new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'This file is larger than 5 MB.'));
    show();
    const pick = () => fireEvent.change(screen.getByTestId('chat-file'), { target: { files: [new File(['x'], 'a.pdf')] } });

    pick();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove rules.pdf' }));
    expect(sendButton()).toBeDisabled();
    pick();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('This file is larger than 5 MB.'));
  });
});
