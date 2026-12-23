import { describe, it, expect } from 'vitest';
import request from 'supertest';
import createHttpApp from '@/interfaces/http/httpServer';
import { createStubAppContext } from '../../helpers/testAppHarness.helper';

const app = () => createHttpApp(createStubAppContext() as any);

/** What a browser sends for a script on the page of a practice shop that runs on this computer. */
const shop = { Origin: 'http://localhost:3000', 'Sec-Fetch-Site': 'same-site' };

describe('pages that are not the app’s own', () => {
  it('are refused before any route, even on this computer', async () => {
    const read = await request(app()).get('/health').set(shop);
    expect(read.status).toBe(403);
    expect(read.body.error.code).toBe('PAGE_NOT_ALLOWED');

    const asked = await request(app()).options('/api/app/runs').set({ ...shop, 'Access-Control-Request-Method': 'POST' });
    expect(asked.status).toBe(403);
  });

  it('are never told that they may read an answer', async () => {
    const own = await request(app()).get('/health').set({ Origin: 'http://localhost:8080', 'Sec-Fetch-Site': 'same-origin' });
    const typed = await request(app()).get('/health');
    const other = await request(app()).get('/health').set(shop);

    expect([own.status, typed.status, other.status]).toEqual([200, 200, 403]);
    for (const res of [own, typed, other]) {
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    }
  });

  it('cannot frame an answer, and nothing in one runs', async () => {
    const res = await request(app()).get('/health');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('may link to the API reference, which runs its own scripts only', async () => {
    const res = await request(app())
      .get('/api/docs/')
      .set({ 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' });
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain("script-src 'unsafe-inline'");
  });
});
