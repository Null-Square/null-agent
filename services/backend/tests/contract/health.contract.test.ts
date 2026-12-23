import { vi, describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createTestServer } from '../unit/helpers/testAppHarness.helper';

vi.mock('@/db/client', () => ({
  db: {},
  checkDbHealth: vi.fn(async () => ({ ok: true, ms: 0 })),
}));

vi.mock('@/shared/auth/localOwner', () => ({ localOwner: vi.fn(async () => ({ id: 'owner-1' })) }));

describe('HTTP contracts - health endpoints', () => {
  it('ready: returns 200 when dependencies are healthy', async () => {
    const { server, close } = createTestServer();
    try {
      const res = await request(server).get('/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('OK');
    } finally {
      await close();
    }
  });

  it('extended: names what is wrong inside, so only to the owner', async () => {
    const { server, close } = createTestServer();
    try {
      expect((await request(server).get('/health/extended')).status).toBe(401);
    } finally {
      await close();
    }
  });

  it('extended: returns 503 when sandbox list fails', async () => {
    const { server, asOwner, close } = createTestServer({
      sandbox: { listSandboxes: vi.fn(async () => { throw new Error('boom'); }) } as any,
    });
    try {
      const res = await request(server).get('/health/extended').set(asOwner);
      expect(res.status).toBe(503);
      expect(res.body.sandboxes).toBe('error');
    } finally {
      await close();
    }
  });
});






