import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useServerReachable } from '@shared/lib/serverReachability';

const RETRY_MS = 4_000;

/**
 * One line, on every page, while the server is not answering.
 *
 * Pages keep showing what they last loaded, which is useful but no longer
 * current, and this is what says so. It asks again until the server is back,
 * then refreshes everything on screen, so nobody has to reload the page.
 */
export function ConnectionNotice() {
  const reachable = useServerReachable();
  const queryClient = useQueryClient();
  const wasUnreachable = useRef(false);

  useEffect(() => {
    if (reachable) {
      if (wasUnreachable.current) void queryClient.invalidateQueries();
      wasUnreachable.current = false;
      return undefined;
    }
    wasUnreachable.current = true;
    /* The scope list is the one thing every page already reads, so asking for
       it again costs nothing new. Its answer is what marks the server as back
       (`serverFetch`), whatever the answer says. */
    const timer = window.setInterval(() => {
      void queryClient.refetchQueries({ queryKey: ['scopes'], type: 'active' });
    }, RETRY_MS);
    return () => window.clearInterval(timer);
  }, [queryClient, reachable]);

  if (reachable) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-[120] flex items-center gap-3 border-b border-border bg-background px-4 py-3 text-sm text-foreground lg:px-10"
    >
      <span aria-hidden className="ns-live-mark h-[7px] w-[7px] flex-none bg-warning" />
      <span>
        <span className="font-semibold">Null AI is not answering.</span>{' '}
        <span className="text-muted-foreground">
          This page shows what was last loaded. It refreshes by itself once the server is back.
        </span>
      </span>
    </div>
  );
}
