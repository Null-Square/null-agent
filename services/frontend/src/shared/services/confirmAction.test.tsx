import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConfirmHost } from '@shared/ui/ConfirmHost';
import { confirmAction } from './confirmAction';

const question = { title: 'Delete this runner?', description: 'It can no longer connect.', confirmLabel: 'Delete runner' };

describe('confirmAction', () => {
  it('resolves to yes on the named button', async () => {
    render(<ConfirmHost />);
    const answer = confirmAction(question);

    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this runner?' });
    expect(dialog).toHaveTextContent('It can no longer connect.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete runner' }));

    await expect(answer).resolves.toBe(true);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('resolves to no on Escape, and starts on the harmless button', async () => {
    render(<ConfirmHost />);
    const answer = confirmAction(question);

    await screen.findByRole('alertdialog');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    await expect(answer).resolves.toBe(false);
  });

  it('answers a question with no when another one replaces it', async () => {
    render(<ConfirmHost />);
    const first = confirmAction(question);
    const second = confirmAction({ ...question, title: 'Delete this scope?' });

    await expect(first).resolves.toBe(false);
    expect(await screen.findByRole('alertdialog', { name: 'Delete this scope?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await expect(second).resolves.toBe(false);
  });
});
