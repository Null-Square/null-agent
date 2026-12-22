import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * The open tab of a page, kept in its address: a reload or a link sent to somebody opens the same tab.
 * The first tab is the default and leaves the address as it is.
 */
export function useTabParam<T extends string>(tabs: readonly T[]): [T, (tab: T) => void] {
  const [params, setParams] = useSearchParams();
  const wanted = params.get('tab');
  const active = tabs.find((tab) => tab === wanted) ?? tabs[0];

  const open = useCallback(
    (tab: T) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (tab === tabs[0]) next.delete('tab');
          else next.set('tab', tab);
          return next;
        },
        { replace: true },
      ),
    // The first tab is all that matters of the list here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setParams, tabs[0]],
  );

  return [active, open];
}
