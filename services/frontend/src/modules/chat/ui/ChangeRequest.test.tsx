import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApprovalRequest } from '@/types/chat';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { ChangeRequest } from './ChangeRequest';

const onApprove = vi.fn<(actionId: string) => Promise<void>>();
const onDeny = vi.fn<(actionId: string) => Promise<void>>();
const show = (request: Partial<ApprovalRequest>, asker?: 'agent') =>
  render(
    <ChangeRequest
      asker={asker}
      request={{ actionId: 'action-1', tool: 'add_scope_target', args: {}, ...request } as ApprovalRequest}
      onApprove={onApprove}
      onDeny={onDeny}
    />,
  );
const answers = () => [screen.getByRole('button', { name: 'Deny' }), screen.getByRole('button', { name: 'Approve' })] as const;

describe('ChangeRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onApprove.mockResolvedValue(undefined);
    onDeny.mockResolvedValue(undefined);
  });

  it('says in plain words what would change', () => {
    show({ args: { value: 'api.shop.test', type: 'domain', verificationMethod: 'dns_txt', note: undefined } });

    const request = screen.getByRole('region', { name: 'The assistant asks for your approval' });
    expect(within(request).getByRole('heading')).toHaveTextContent('Add a target to this scope');
    const rows = within(request).getAllByRole('term').map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(rows).toEqual([['Target', 'api.shop.test'], ['Kind', 'Domain'], ['Proof', 'DNS record']]);
  });

  it('hides nothing of a change it does not know', () => {
    show({
      tool: 'send_report_by_mail',
      args: { recipientList: ['a@shop.test', 'b@shop.test'], attachPdf: true, subject: null, options: { onlyOpen: false } },
    }, 'agent');

    expect(screen.getByRole('region', { name: 'The agent asks for your approval' })).toHaveTextContent('Send report by mail');
    expect(screen.getByText('Recipient list').nextElementSibling).toHaveTextContent('a@shop.test, b@shop.test');
    expect(screen.getByText('Attach pdf').nextElementSibling).toHaveTextContent('Yes');
    expect(screen.getByText('Subject').nextElementSibling).toHaveTextContent('Nothing (it is cleared)');
    expect(screen.getByText('Options').nextElementSibling).toHaveTextContent('Only open: No');
  });

  it.each([['Approve', onApprove], ['Deny', onDeny]] as const)('%s answers once', async (name, answer) => {
    let finish = () => {};
    answer.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    show({});
    fireEvent.click(screen.getByRole('button', { name }));

    answers().forEach((button) => expect(button).toBeDisabled());
    expect(answer).toHaveBeenCalledExactlyOnceWith('action-1');
    finish();
    // It stays answered until the conversation takes it away.
    await waitFor(() => answers().forEach((button) => expect(button).toBeDisabled()));
  });

  it('can be answered again when the answer did not arrive', async () => {
    onApprove.mockRejectedValueOnce(new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'This request was answered already.'));
    show({});
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This request was answered already.');
    answers().forEach((button) => expect(button).toBeEnabled());
  });
});
