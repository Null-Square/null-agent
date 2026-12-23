import { useEffect, useRef, useState } from 'react';

/**
 * Keeps a loading screen up long enough to be read.
 *
 * `.ns-loader-reveal` shows nothing for the first 150 ms, so a fast load has no loader. This holds
 * one that was seen for at least `minMs`. Between the two, no length of wait makes it flicker. A
 * load of 200 ms looks like `minMs`, which is right for starting the app and wrong for a button.
 */
export const useMinimumVisible = (active: boolean, minMs = 500): boolean => {
  const [held, setHeld] = useState(active);
  /* When it became visible. `null` while hidden — not 0, which is a real
     timestamp and would make the first frame look infinitely old. */
  const shownAt = useRef<number | null>(active ? Date.now() : null);

  useEffect(() => {
    if (active) {
      if (shownAt.current === null) shownAt.current = Date.now();
      setHeld(true);
      return;
    }

    if (shownAt.current === null) {
      setHeld(false);
      return;
    }

    const remaining = minMs - (Date.now() - shownAt.current);
    if (remaining <= 0) {
      shownAt.current = null;
      setHeld(false);
      return;
    }

    const timer = setTimeout(() => {
      shownAt.current = null;
      setHeld(false);
    }, remaining);
    return () => clearTimeout(timer);
  }, [active, minMs]);

  return held;
};
