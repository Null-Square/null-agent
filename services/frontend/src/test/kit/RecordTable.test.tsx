import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RecordTable } from '@null-ai/design-tokens/ui';

const rowsUpTo = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `row-${index + 1}` }));

const table = (count: number, onRowClick?: () => void) => (
  <RecordTable
    rows={rowsUpTo(count)}
    getRowKey={(row) => row.id}
    title={(row) => row.id}
    rowActionLabel={(row) => `Open ${row.id}`}
    onRowClick={onRowClick}
    columns={[]}
  />
);
const rowsShown = () => screen.getAllByRole('button', { name: /^Open row/ }).length;

describe('RecordTable', () => {
  it('draws a hundred rows at a time, and goes on at the first new one', () => {
    render(table(230, vi.fn()));
    expect(rowsShown()).toBe(100);
    expect(screen.getByText('100 of 230')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show 100 more' }));
    expect(rowsShown()).toBe(200);
    expect(screen.getByRole('button', { name: 'Open row-101' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Show 30 more' }));
    expect(rowsShown()).toBe(230);
    expect(screen.getByRole('button', { name: 'Open row-201' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Show/ })).toBeNull();
  });

  it('offers nothing more when everything is there', () => {
    render(table(100, vi.fn()));
    expect(screen.queryByRole('button', { name: /^Show/ })).toBeNull();
  });

  it('goes on at the first new row also where rows open nothing', () => {
    render(table(101));
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more' }));
    expect(document.activeElement).toHaveTextContent('row-101');
  });
});
