import { useEffect, useRef, type RefObject, type UIEvent } from 'react';

/**
 * Keeps a view that scrolls at its end while its content grows, as a terminal does, unless the reader has
 * scrolled up to read something else.
 */
export const useStickToEnd = <T extends HTMLElement = HTMLDivElement>(): {
  viewRef: RefObject<T | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  onScroll: (event: UIEvent<T>) => void;
} => {
  const viewRef = useRef<T | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const isAtEnd = useRef(true);

  useEffect(() => {
    const view = viewRef.current;
    const content = contentRef.current;
    if (!view || !content || typeof ResizeObserver === 'undefined') return undefined;
    // Text, a table and a picture get their height at different times, so the sizes are watched, not the messages.
    const observer = new ResizeObserver(() => {
      if (isAtEnd.current) view.scrollTop = view.scrollHeight;
    });
    observer.observe(view);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return {
    viewRef,
    contentRef,
    onScroll: ({ currentTarget: view }) => {
      isAtEnd.current = view.scrollHeight - view.scrollTop - view.clientHeight < 80;
    },
  };
};
