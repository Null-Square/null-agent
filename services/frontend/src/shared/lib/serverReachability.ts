/**
 * Whether the Null AI server is answering at all.
 *
 * A stopped server fails every request on every page at once. Each page saying
 * so on its own is the same fact ten times, and pages that still hold data say
 * nothing and quietly go stale. So reachability is one fact, kept here, fed by
 * every request the app makes (`serverFetch`) and shown once (`ConnectionNotice`).
 */

import { useSyncExternalStore } from 'react';

import { ApiError, ERROR_CODES, isApiError } from './apiError';

let reachable = true;
const listeners = new Set<() => void>();

const setReachable = (next: boolean): void => {
  if (reachable === next) return;
  reachable = next;
  listeners.forEach((listener) => listener());
};

/** True when nothing answered, as opposed to the server answering "no". */
export const isUnreachable = (error: unknown): boolean =>
  isApiError(error) && error.code === ERROR_CODES.NETWORK_CONNECTION_FAILED;

/**
 * The web server in front answers 502 or 504 when the backend behind it does
 * not, with a page of its own. The backend sends 502 too, for a model provider
 * that failed, but always as JSON with a reason worth showing.
 */
const isGatewayPage = (response: Response): boolean =>
  (response.status === 502 || response.status === 504) &&
  !response.headers.get('content-type')?.includes('json');

/**
 * `fetch` for the Null AI server. Every request layer goes through it.
 *
 * The one difference: when nothing answers, it fails with an error that says
 * so, which a page can show and nobody can confuse with a bug in the page.
 */
export const serverFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  let response: Response | null = null;
  try {
    response = await fetch(input, init);
  } catch (error) {
    // The page gave up on the request, which says nothing about the server.
    if ((error as { name?: string } | null)?.name === 'AbortError') throw error;
  }

  if (!response || isGatewayPage(response)) {
    setReachable(false);
    throw new ApiError(
      ERROR_CODES.NETWORK_CONNECTION_FAILED,
      'Null AI is not answering. Check that it is still running, then try again.',
    );
  }
  setReachable(true);
  return response;
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useServerReachable = (): boolean =>
  useSyncExternalStore(subscribe, () => reachable, () => true);
