import type { NextFunction, Request, Response } from 'express';

import { localSettings } from '@/config/configSchema';

/**
 * The app's only door. Null AI has no sign-in, and its agent runs commands, so it answers only this
 * computer, and among the pages open on it only its own:
 *
 * - The request's Host must be this computer. That keeps a web page from reaching the app through a
 *   name that points at 127.0.0.1 (DNS rebinding) and keeps the app off your network.
 * - A request a page sends must come from the app's own page. Other programs serve pages on this
 *   computer too, a practice shop full of holes on localhost:3000 for one, and a browser sends the
 *   owner's cookie along with their requests because a cookie knows no port. So the whole address
 *   counts, the port included.
 *
 * Opening a link to the app stays possible: the page that holds the link cannot read what comes back,
 * and nothing is changed by a GET.
 *
 * Anything else is refused before any route sees it. Add host names with NULL_AI_ALLOWED_HOSTS
 * (comma-separated, no ports).
 */
const DEFAULT_HOSTS = ['localhost', '127.0.0.1', '::1', 'host.docker.internal'];

const parseHost = (header: string | undefined): string | null => {
  if (!header) return null;
  const value = header.trim().toLowerCase();
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    return end > 0 ? value.slice(1, end) : null;
  }
  const colon = value.lastIndexOf(':');
  return colon > 0 ? value.slice(0, colon) : value;
};

/** The host and port of a page's address, as a browser writes them into Host. */
const hostOfPage = (origin: string): string | null => {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
};

/** A person opens the address in a tab: the page they come from never sees the answer. */
const opensInTab = (req: Request): boolean =>
  req.method === 'GET' &&
  req.headers['sec-fetch-mode'] === 'navigate' &&
  req.headers['sec-fetch-dest'] === 'document';

const fromOwnPage = (req: Request): boolean => {
  // Every current browser says where a request comes from, except to an address without https that
  // is not this computer. There, Origin is on everything that could change something.
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined) return site === 'same-origin' || site === 'none' || opensInTab(req);
  const origin = req.headers.origin;
  return origin === undefined || hostOfPage(origin) === req.headers.host?.trim().toLowerCase();
};

export const allowedHosts = (env: NodeJS.ProcessEnv = process.env): Set<string> =>
  new Set([...DEFAULT_HOSTS, ...localSettings(env).NULL_AI_ALLOWED_HOSTS]);

export const createLocalHostOnly = (hosts: Set<string> = allowedHosts()) => {
  const isLocal = (host: string | null): boolean =>
    Boolean(host && (hosts.has(host) || host.endsWith('.localhost')));

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!isLocal(parseHost(req.headers.host))) {
      res.status(403).json({
        error: {
          code: 'HOST_NOT_ALLOWED',
          message: 'Null AI answers only on this computer. Open it at http://localhost, or add this host to NULL_AI_ALLOWED_HOSTS.',
        },
      });
      return;
    }
    if (!fromOwnPage(req)) {
      res.status(403).json({
        error: {
          code: 'PAGE_NOT_ALLOWED',
          message: 'Null AI answers only to its own pages. This request came from another page.',
        },
      });
      return;
    }
    next();
  };
};
