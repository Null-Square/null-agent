import { useEffect, useReducer } from 'react';

/** Draws a component again every so often, for what depends on the clock. */
export const useTick = (everyMs: number, isActive = true): void => {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!isActive) return undefined;
    const timer = window.setInterval(tick, everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs, isActive]);
};
