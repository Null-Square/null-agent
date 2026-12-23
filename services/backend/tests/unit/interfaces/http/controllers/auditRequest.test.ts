import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ log: vi.fn(), localOwner: vi.fn(), membership: vi.fn() }));

vi.mock('@/domains/security-ops/audit/securityOpsServices', () => ({ securityOpsAuditService: { log: mocks.log } }));
vi.mock('@/shared/auth/localOwner', () => ({ localOwner: mocks.localOwner }));
vi.mock('@/shared/auth/resolveOrgMembership', () => ({ resolvePrimaryOrganizationMembership: mocks.membership }));

import { auditOwnerLinkUsed, auditOwnRequest } from '@/interfaces/http/controllers/auditRequest';

const requestFrom = (values: Partial<Request> = {}) =>
  ({ ip: '127.0.0.1', requestId: 'req-1', get: () => 'Firefox', ...values }) as unknown as Request;
const origin = { requestId: 'req-1', ip: '127.0.0.1', userAgent: 'Firefox' };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.localOwner.mockResolvedValue({ id: 'owner-1' });
  mocks.membership.mockResolvedValue({ organizationId: 'org-1', role: 'admin' });
});

describe('auditOwnRequest', () => {
  const entry = { action: 'model.connected', resourceType: 'model', metadata: { via: 'setup' } };
  const user = { id: 'user-1' } as Request['user'];

  it('writes who did it, for which organization and from where', async () => {
    await auditOwnRequest(requestFrom({ user, organizationId: 'org-1' }), entry);
    expect(mocks.log).toHaveBeenCalledExactlyOnceWith({
      organizationId: 'org-1',
      actorId: 'user-1',
      actorType: 'user',
      action: 'model.connected',
      resourceType: 'model',
      metadata: { ...origin, via: 'setup' },
    });
  });

  it('writes nothing it cannot attribute', async () => {
    await auditOwnRequest(requestFrom({ organizationId: 'org-1' }), entry);
    await auditOwnRequest(requestFrom({ user }), entry);
    expect(mocks.log).not.toHaveBeenCalled();
  });

  it('does not fail what was done when the line cannot be written', async () => {
    mocks.log.mockRejectedValue(new Error('disk full'));
    await expect(auditOwnRequest(requestFrom({ user, organizationId: 'org-1' }), entry)).resolves.toBeUndefined();
  });
});

describe('auditOwnerLinkUsed', () => {
  it('writes down where the link was opened', async () => {
    await auditOwnerLinkUsed(requestFrom());
    expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({
      organizationId: 'org-1',
      actorId: 'owner-1',
      action: 'owner.link_used',
      metadata: origin,
    }));
  });

  it('never fails the sign-in', async () => {
    mocks.localOwner.mockRejectedValue(new Error('database is starting'));
    await expect(auditOwnerLinkUsed(requestFrom())).resolves.toBeUndefined();
  });
});
