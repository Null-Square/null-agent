import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConfirmHost } from '@shared/ui/ConfirmHost';
import { confirmAction } from './confirmAction';

const question = { title: 'Delete this automation?', description: 'It starts nothing any more.', confirmLabel: 'Delete automation' };

describe('confirmAction', () => {
  it('resolves to yes on the named button', async () => {
    render(<ConfirmHost />);
    const answer = confirmAction(question);

    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this automation?' });
    expect(dialog).toHaveTextContent('It starts nothing any more.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete automation' }));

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
