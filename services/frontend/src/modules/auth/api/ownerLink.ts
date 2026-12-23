import { serverFetch } from '@shared/lib/serverReachability';

/**
 * The link Null AI prints when it starts ends in `#key=…`. A browser never sends the part after `#`
 * to a server, so the key reaches only this page. It is taken out of the address at once, then traded
 * at `POST /api/auth/claim` for the owner cookie, which this browser keeps.
 */
const KEY_IN_FRAGMENT = /(?:^#|&)key=([A-Za-z0-9_-]{43})(?:&|$)/;

/** Held only until the server takes it: the link is often opened while the server still starts. */
let unclaimedKey: string | null = null;

/** Moves the key from the address bar into memory. Call it before anything renders. */
export function takeOwnerKeyFromLink(): void {
  const match = KEY_IN_FRAGMENT.exec(window.location.hash);
  if (!match) return;
  unclaimedKey = match[1];
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
}

/** Trades a held key for the owner cookie. Keeps it for the next try while nothing answers. */
export async function claimOwnerKey(): Promise<void> {
  if (!unclaimedKey) return;
  try {
    await serverFetch('/api/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ key: unclaimedKey }),
    });
    // Taken or refused, the server has decided. The door explains what to do when it was refused.
    unclaimedKey = null;
  } catch {
    // Nothing answered. `AuthProvider` asks again.
  }
}
