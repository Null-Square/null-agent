import type { NextFunction, Request, Response } from 'express';

/**
 * What a browser may do with an answer of the API. The answers hold what targets sent back, so none of
 * them is ever a page: nothing in one runs, loads or can be framed, and no other site gets to use it.
 * The web app's own pages get their rules from nginx.conf.
 */
export const apiHeaders = (_req: Request, res: Response, next: NextFunction): void => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
};

/** The API reference is a page: Swagger UI, with its own scripts and pictures and nobody else's. */
export const docsHeaders = (_req: Request, res: Response, next: NextFunction): void => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  next();
};
