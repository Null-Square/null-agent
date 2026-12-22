import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStickToEnd } from './useStickToEnd';

let resize: () => void;
const disconnect = vi.fn();

function View() {
  const { viewRef, contentRef, onScroll } = useStickToEnd();
  return <div ref={viewRef} onScroll={onScroll} data-testid="view"><div ref={contentRef} /></div>;
}
const show = () => {
  const { unmount } = render(<View />);
  const view = screen.getByTestId('view');
  Object.defineProperty(view, 'clientHeight', { value: 300 });
  const grow = (height: number) => {
    Object.defineProperty(view, 'scrollHeight', { value: height, configurable: true });
    resize();
  };
  return { view, grow, unmount };
};

describe('useStickToEnd', () => {
  beforeEach(() => {
    disconnect.mockClear();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect = disconnect;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('follows what is added while the reader is at the end', () => {
    const { view, grow, unmount } = show();
    grow(1_000);
    expect(view.scrollTop).toBe(1_000);
    grow(1_500);
    expect(view.scrollTop).toBe(1_500);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it('leaves a reader alone who has scrolled up, until they are back at the end', () => {
    const { view, grow } = show();
    grow(1_000);
    view.scrollTop = 100;
    fireEvent.scroll(view);
    grow(1_500);
    expect(view.scrollTop).toBe(100);

    view.scrollTop = 1_200;
    fireEvent.scroll(view);
    grow(2_000);
    expect(view.scrollTop).toBe(2_000);
  });
});
