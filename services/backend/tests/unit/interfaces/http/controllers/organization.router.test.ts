import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createOrganizationRouter } from '@/interfaces/http/controllers/organization.router';

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  auditRequest: vi.fn(),
  pass: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('@/db/client', () => ({ db: {} }));
vi.mock('@/shared/middleware/auth.middleware', () => ({
  authMiddleware: (req: { user?: object }, _res: unknown, next: () => void) => {
    req.user = { id: 'owner' };
    next();
  },
}));
vi.mock('@/interfaces/http/middleware/orgContext', () => ({ requirePrimaryOrgContext: mocks.pass }));
vi.mock('@/interfaces/http/middleware/requireCapability', () => ({ requireCapability: () => mocks.pass }));
vi.mock('@/shared/auth/authorization/AuthorizationService', () => ({ authorizationService: {} }));
vi.mock('@/domains/security-ops/audit/AuditService', () => ({ AuditService: vi.fn() }));
vi.mock('@/interfaces/http/controllers/auditRequest', () => ({ auditRequest: mocks.auditRequest }));
vi.mock('@/domains/security-ops/organization/OrganizationService', () => ({
  OrganizationService: vi.fn(() => ({
    getForUser: async () => ({ id: 'org-1', name: 'Acme', operationalContext: 'Payments' }),
    update: mocks.update,
  })),
}));

describe('PUT /organization', () => {
  const app = express().use(express.json()).use('/organization', createOrganizationRouter());
  const save = (body: object) => request(app).put('/organization').send(body);

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockImplementation(async (id: string, changes: object) => ({ id, name: 'Acme', ...changes }));
  });

  it('takes a name as short as people give their companies', async () => {
    await save({ name: ' HP ' }).expect(200);
    expect(mocks.update).toHaveBeenCalledWith('org-1', { name: 'HP' });
    expect(mocks.auditRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'org-1',
      expect.objectContaining({ action: 'organization.profile_updated' }),
    );
  });

  it('changes only what was sent, and stores an empty description as none', async () => {
    await save({ operationalContext: '   ' }).expect(200);
    expect(mocks.update).toHaveBeenCalledWith('org-1', { operationalContext: null });
  });

  it.each([
    [{ name: '  ' }, 'Give the organization a name.'],
    [{ name: 'x'.repeat(121) }, 'The name can have at most 120 characters.'],
    [{ operationalContext: 'x'.repeat(501) }, 'The description can have at most 500 characters.'],
  ])('refuses %j and says why', async (body, message) => {
    const response = await save(body).expect(400);
    expect(response.body.message).toBe(message);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.auditRequest).not.toHaveBeenCalled();
  });
});
