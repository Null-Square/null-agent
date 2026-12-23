import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';

import { allowedHosts, createLocalHostOnly } from '@/interfaces/http/middleware/localHostOnly';

const call = (headers: Record<string, string>, { method = 'GET', env = {} }: { method?: string; env?: NodeJS.ProcessEnv } = {}) => {
  const door = createLocalHostOnly(allowedHosts(env));
  const next = vi.fn();
  const json = vi.fn();
  const res = { status: vi.fn(() => ({ json })) } as unknown as Response;
  door({ headers, method } as unknown as Request, res, next as unknown as NextFunction);
  return { passed: next.mock.calls.length === 1, status: res.status, code: json.mock.calls[0]?.[0].error.code };
};

const APP = 'localhost:8080';

describe('localHostOnly', () => {
  it('lets in requests addressed to this computer', () => {
    for (const host of ['localhost:3001', '127.0.0.1:3001', '[::1]:3001', 'app.localhost:8081', 'host.docker.internal:3001']) {
      expect(call({ host }).passed, host).toBe(true);
    }
  });

  it('refuses a name that only points at this computer (DNS rebinding)', () => {
    const answer = call({ host: 'attacker.example:3001', 'sec-fetch-site': 'same-origin' });
    expect(answer.passed).toBe(false);
    expect(answer.status).toHaveBeenCalledWith(403);
    expect(answer.code).toBe('HOST_NOT_ALLOWED');
  });

  it('refuses a request with no Host', () => {
    expect(call({}).passed).toBe(false);
  });

  it('lets in a host the person named', () => {
    const env = { NULL_AI_ALLOWED_HOSTS: 'nullbox, other' };
    expect(call({ host: 'nullbox:3001' }).passed).toBe(false);
    expect(call({ host: 'nullbox:3001' }, { env }).passed).toBe(true);
  });

  describe('among pages, answers only the app’s own', () => {
    it('lets in its own page, and an address the person typed', () => {
      expect(call({ host: APP, origin: `http://${APP}`, 'sec-fetch-site': 'same-origin' }, { method: 'POST' }).passed).toBe(true);
      expect(call({ host: APP, 'sec-fetch-site': 'none' }).passed).toBe(true);
    });

    it('refuses the page of another program on this computer: only the port tells them apart', () => {
      for (const method of ['GET', 'POST', 'OPTIONS']) {
        const answer = call({ host: APP, origin: 'http://localhost:3000', 'sec-fetch-site': 'same-site' }, { method });
        expect(answer.passed, method).toBe(false);
        expect(answer.code).toBe('PAGE_NOT_ALLOWED');
      }
    });

    it('refuses a page on another site', () => {
      expect(call({ host: APP, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }, { method: 'POST' }).passed).toBe(false);
      // A picture or a script tag carries no Origin.
      expect(call({ host: APP, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' }).passed).toBe(false);
    });

    it('lets a link open the app in a tab, but not in a frame and not with a form that posts', () => {
      const opened = { host: APP, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' };
      expect(call({ ...opened, 'sec-fetch-dest': 'document' }).passed).toBe(true);
      expect(call({ ...opened, 'sec-fetch-dest': 'iframe' }).passed).toBe(false);
      expect(call({ ...opened, 'sec-fetch-dest': 'document' }, { method: 'POST' }).passed).toBe(false);
    });

    it('goes by Origin, port included, when the browser does not say where a request comes from', () => {
      const env = { NULL_AI_ALLOWED_HOSTS: 'nullbox' };
      const from = (origin: string) => call({ host: 'nullbox:8080', origin }, { method: 'POST', env }).passed;
      expect(from('http://nullbox:8080')).toBe(true);
      expect(from('http://nullbox:3000')).toBe(false);
      expect(from('https://evil.example')).toBe(false);
      expect(from('null')).toBe(false);
    });
  });
});
