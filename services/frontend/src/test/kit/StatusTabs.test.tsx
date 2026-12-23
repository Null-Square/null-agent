import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StatusTabs, type StatusTabItem } from '@null-ai/design-tokens/ui';

const ITEMS: StatusTabItem[] = [
  { value: 'recon', label: 'Recon' },
  { value: 'later', label: 'Validation', disabled: true },
  { value: 'enumeration', label: 'Enumeration', count: 3 },
];
const onChange = vi.fn();
function Strip({ start = 'recon' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return <StatusTabs aria-label="Phases" items={ITEMS} value={value} onChange={(next) => { onChange(next); setValue(next); }} />;
}
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

describe('StatusTabs', () => {
  it('is one stop on the keyboard, and the arrow keys move along it', () => {
    render(<Strip />);
    expect(screen.getAllByRole('tab').map((item) => item.tabIndex)).toEqual([0, -1, -1]);

    tab(/Recon/).focus();
    press('ArrowRight');
    expect(tab(/Enumeration/)).toHaveFocus();
    expect(tab(/Enumeration/)).toHaveAttribute('aria-selected', 'true');
    press('ArrowRight');
    expect(tab(/Recon/)).toHaveFocus();
    press('End');
    expect(tab(/Enumeration/)).toHaveFocus();
    press('Home');
    expect(tab(/Recon/)).toHaveFocus();
  });

  it('cannot open what is not there yet', () => {
    onChange.mockClear();
    render(<Strip />);
    fireEvent.click(tab(/Validation/));
    expect(tab(/Validation/)).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('can still be reached by keyboard when nothing in it is open', () => {
    render(<Strip start="something else" />);
    expect(tab(/Recon/).tabIndex).toBe(0);
  });
});
