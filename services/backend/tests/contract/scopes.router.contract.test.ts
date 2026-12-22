import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { AppError } from '@/shared/errors';
import { ERROR_CODES, TARGET_VERIFICATION_STATEMENT } from '@null-ai/contracts';

const dbMocks = vi.hoisted(() => {
  const selectLimitRows = { current: [] as any[] };

  const selectChain: any = {
    from: vi.fn(() => selectChain),
    innerJoin: vi.fn(() => selectChain),
    where: vi.fn(() => selectChain),
    orderBy: vi.fn(() => selectChain),
    limit: vi.fn(() => Promise.resolve(selectLimitRows.current)),
  };

  const db = {
    select: vi.fn(() => selectChain),
    transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback(db)),
  };

  return {
    selectLimitRows,
    selectChain,
    db,
  };
});

const orgServiceMocks = vi.hoisted(() => ({
  getForUser: vi.fn(),
}));

const scopeServiceMocks = vi.hoisted(() => ({
  list: vi.fn(),
  getById: vi.fn(),
  create: vi.fn(),
  addTarget: vi.fn(),
  removeTarget: vi.fn(),
  verifyTarget: vi.fn(),
  checkVerificationStatus: vi.fn(),
}));

const scopeArchiveServiceMocks = vi.hoisted(() => ({
  archive: vi.fn(),
  restore: vi.fn(),
}));

const auditLog = vi.hoisted(() => vi.fn());

const accessMaterialServiceMocks = vi.hoisted(() => ({
  listForScope: vi.fn(),
  createForScope: vi.fn(),
  updateForScope: vi.fn(),
  deleteForScope: vi.fn(),
}));

const scopeAuthorizationMocks = vi.hoisted(() => ({
  readContract: vi.fn(),
  assertStatementCoversChange: vi.fn(),
  record: vi.fn(),
}));

vi.mock('@/db/client', () => ({
  db: dbMocks.db,
}));

vi.mock('@/shared/middleware/auth.middleware', () => ({
  authMiddleware: (req: { user?: { id: string } }, _res: unknown, next: () => void) => {
    req.user = { id: 'user-1' };
    next();
  },
}));

vi.mock('@/interfaces/http/middleware/orgContext', () => ({
  requireScopeOrgContext:
    () =>
    (req: { organizationId?: string; orgRole?: string; orgContextSource?: string }, _res: unknown, next: () => void) => {
      req.organizationId = 'org-1';
      req.orgRole = 'admin';
      req.orgContextSource = 'resource';
      next();
    },
}));

vi.mock('@/interfaces/http/middleware/requireCapability', () => ({
  requireCapability:
    () =>
    (_req: unknown, _res: unknown, next: () => void) => {
      next();
    },
}));

vi.mock('@/domains/security-ops/organization/OrganizationService', () => ({
  OrganizationService: class MockOrganizationService {
    getForUser = orgServiceMocks.getForUser;
  },
}));

vi.mock('@/domains/security-ops/scopes/ScopeService', () => ({
  ScopeService: class MockScopeService {
    list = scopeServiceMocks.list;
    getById = scopeServiceMocks.getById;
    create = scopeServiceMocks.create;
    addTarget = scopeServiceMocks.addTarget;
    removeTarget = scopeServiceMocks.removeTarget;
    verifyTarget = scopeServiceMocks.verifyTarget;
    checkVerificationStatus = scopeServiceMocks.checkVerificationStatus;
  },
}));

vi.mock('@/domains/security-ops/scopes/ScopeArchiveService', () => ({
  ScopeArchiveService: class MockScopeArchiveService {
    archive = scopeArchiveServiceMocks.archive;
    restore = scopeArchiveServiceMocks.restore;
  },
}));

vi.mock('@/domains/security-ops/scopes/ScopeAccessMaterialService', () => ({
  ScopeAccessMaterialService: class MockScopeAccessMaterialService {
    listForScope = accessMaterialServiceMocks.listForScope;
    createForScope = accessMaterialServiceMocks.createForScope;
    updateForScope = accessMaterialServiceMocks.updateForScope;
    deleteForScope = accessMaterialServiceMocks.deleteForScope;
  },
}));

vi.mock('@/domains/security-ops/scopes/ScopeAuthorizationRecorder', () => ({
  ScopeAuthorizationRecorder: class MockScopeAuthorizationRecorder {
    readContract = scopeAuthorizationMocks.readContract;
    assertStatementCoversChange = scopeAuthorizationMocks.assertStatementCoversChange;
    record = scopeAuthorizationMocks.record;
  },
}));

vi.mock('@/domains/security-ops/audit/AuditService', () => ({
  AuditService: class MockAuditService {
    log = auditLog;
  },
}));

import { createScopesRouter } from '@/interfaces/http/controllers/scopes.router';

describe('scopes.router contract', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NODE_ENV = 'test';
    orgServiceMocks.getForUser.mockResolvedValue({ id: 'org-1' });
    auditLog.mockResolvedValue(undefined);
    scopeServiceMocks.list.mockResolvedValue([
      {
        id: 'scope-1',
        name: 'Production',
        executionNetwork: 'external',
        safeMode: true,
        roeDocument: null,
        status: 'active',
        whiteboxEnabled: false,
        connectedRepoCount: 0,
        accessMaterialCount: 0,
        targetCount: 1,
        verifiedTargetCount: 1,
      },
    ]);
    scopeServiceMocks.getById.mockResolvedValue({
      scope: { id: 'scope-1', name: 'Production', accessMaterialCount: 2 },
      targets: [],
    });
    scopeAuthorizationMocks.readContract.mockResolvedValue({
      roots: [{ type: 'domain', value: 'api.example.com' }],
      exclusions: [],
      impactTolerance: 'safe',
      executionNetwork: 'external',
    });
    scopeAuthorizationMocks.assertStatementCoversChange.mockResolvedValue(undefined);
    scopeAuthorizationMocks.record.mockResolvedValue(undefined);
    scopeServiceMocks.create.mockResolvedValue({
      id: 'scope-new',
      name: 'New Scope',
      executionNetwork: 'external',
      safeMode: true,
      roeDocument: null,
      status: 'active',
    });
    scopeServiceMocks.addTarget.mockResolvedValue({
      id: 'target-1',
      scopeId: 'scope-1',
      type: 'domain',
      value: 'example.com',
      verified: false,
      verificationMethod: 'dns_txt',
      verificationToken: 'verify-token',
      verifiedAt: null,
    });
    accessMaterialServiceMocks.listForScope.mockResolvedValue([]);
    accessMaterialServiceMocks.createForScope.mockResolvedValue({
      id: 'material-1',
      scopeId: 'scope-1',
      kind: 'bearer_token',
      label: 'Staging API',
      username: null,
      headerName: null,
      notes: 'Scoped token',
      appliesToHosts: ['api.example.com'],
      lastUsedAt: null,
      createdAt: new Date('2026-04-03T10:00:00.000Z'),
      updatedAt: new Date('2026-04-03T10:00:00.000Z'),
    });
    accessMaterialServiceMocks.updateForScope.mockResolvedValue({
      id: 'material-1',
      scopeId: 'scope-1',
      kind: 'bearer_token',
      label: 'Updated Token',
      username: null,
      headerName: null,
      notes: 'Rotated',
      appliesToHosts: ['api.example.com'],
      lastUsedAt: null,
      createdAt: new Date('2026-04-03T10:00:00.000Z'),
      updatedAt: new Date('2026-04-03T11:00:00.000Z'),
    });
    accessMaterialServiceMocks.deleteForScope.mockResolvedValue(undefined);
    dbMocks.selectLimitRows.current = [];
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('returns latest scope-level pentest plan note', async () => {
    dbMocks.selectLimitRows.current = [
      {
        id: 'note-1',
        scopeId: 'scope-1',
        assetId: null,
        ntype: 'pentest.plan',
        data: {
          recommended_next_task: 'web-app-scan',
          rationale: 'Endpoint coverage exists but parameter testing is incomplete',
          priority_targets: ['api.example.com'],
          confidence: 0.9,
        },
      },
    ];

    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).get('/api/app/scopes/scope-1/plan');

    expect(response.status).toBe(200);
    expect(response.body.plan).toBeTruthy();
    expect(response.body.plan.ntype).toBe('pentest.plan');
    expect(response.body.plan.data.recommended_next_task).toBe('web-app-scan');
    expect(scopeServiceMocks.getById).toHaveBeenCalledWith('org-1', 'scope-1');
  });

  it('returns null plan payload when no pentest plan note exists', async () => {
    dbMocks.selectLimitRows.current = [];

    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).get('/api/app/scopes/scope-1/plan');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ plan: null });
  });

  it('does not expose the generic scope-notes projection', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app)
      .get('/api/app/scopes/scope-1/notes?ntype=approach.tried');

    expect(response.status).toBe(404);
    expect(dbMocks.db.select).not.toHaveBeenCalled();
  });

  it('writes down who verified a target, and the statement they agreed to', async () => {
    const waiting = { type: 'domain', value: 'example.com', verified: false, verifiedAt: null, verificationMethod: 'dns_txt' };
    const verified = { ...waiting, verified: true, verifiedAt: new Date('2026-04-03T10:00:00.000Z') };
    scopeServiceMocks.checkVerificationStatus.mockResolvedValueOnce(waiting).mockResolvedValueOnce(verified);
    scopeServiceMocks.verifyTarget.mockResolvedValue({ verified: true, reason: 'verified', message: 'Found.' });
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).post('/api/app/scopes/scope-1/verify').send({ targetId: 'target-1', method: 'dns_txt' });

    expect(response.status).toBe(200);
    expect(scopeServiceMocks.verifyTarget).toHaveBeenCalledWith('scope-1', 'target-1', 'dns_txt');
    expect(auditLog).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      action: 'scope.target_verified',
      actorId: 'user-1',
      resourceId: 'target-1',
      changes: {
        before: { verified: false, verificationMethod: 'dns_txt' },
        after: { scopeId: 'scope-1', type: 'domain', value: 'example.com', verified: true, verificationMethod: 'dns_txt' },
      },
      metadata: expect.objectContaining({ statement: TARGET_VERIFICATION_STATEMENT }),
    }));

    // A look that finds nothing new is not news.
    auditLog.mockClear();
    scopeServiceMocks.checkVerificationStatus.mockResolvedValue(waiting);
    await request(app).post('/api/app/scopes/scope-1/verify').send({ targetId: 'target-1' });
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('has no way to verify a target without a proof', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).post('/api/app/scopes/scope-1/verify-auto').send({ targetId: 'target-1' });

    expect(response.status).toBe(404);
  });

  it('lists scopes with target summary counts', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).get('/api/app/scopes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      expect.objectContaining({
        id: 'scope-1',
        targetCount: 1,
        verifiedTargetCount: 1,
      }),
    ]);
    expect(scopeServiceMocks.list).toHaveBeenCalledWith('org-1', { includeArchived: false });

    await request(app).get('/api/app/scopes?include=archived');
    expect(scopeServiceMocks.list).toHaveBeenLastCalledWith('org-1', { includeArchived: true });
  });

  it('archives and restores a scope, and records both', async () => {
    scopeArchiveServiceMocks.archive.mockResolvedValue({ automationsTurnedOff: 2, runsCancelled: 1 });
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const archived = await request(app).delete('/api/app/scopes/scope-1');
    const restored = await request(app).post('/api/app/scopes/scope-1/restore');

    expect(archived.body).toEqual({ automationsTurnedOff: 2, runsCancelled: 1 });
    expect(restored.status).toBe(204);
    expect(scopeArchiveServiceMocks.archive).toHaveBeenCalledWith('org-1', 'scope-1');
    expect(scopeArchiveServiceMocks.restore).toHaveBeenCalledWith('org-1', 'scope-1');
    expect(auditLog.mock.calls.map(([entry]) => entry.action)).toEqual(['scope.archived', 'scope.restored']);
    expect(auditLog.mock.calls[0][0].changes.after).toEqual({
      status: 'archived',
      automationsTurnedOff: 2,
      runsCancelled: 1,
    });
  });

  it('does not let a plain update archive or revive a scope', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).put('/api/app/scopes/scope-1').send({ status: 'active' });

    expect(response.status).toBe(400);
    expect(response.body.userMessage).toContain('/restore');
    expect(auditLog).not.toHaveBeenCalled();
  });

  it.each([
    ['post', '/api/app/scopes', {}, 'Give the scope a name.'],
    ['post', '/api/app/scopes', { name: 'Acme', targets: [{ type: 'ip_range', value: '10.0.0.0/8' }] }, 'targets.0.type'],
    ['post', '/api/app/scopes', { name: 'Acme', targets: [{ type: 'domain', value: ' ' }] }, 'Say which domain or address'],
    ['post', '/api/app/scopes/scope-1/targets', { type: 'network', value: '10.0.0.0/8' }, 'type'],
    ['post', '/api/app/scopes/scope-1/targets', { type: 'domain', value: 'a.test', verificationMethod: 'lab' }, 'verificationMethod'],
    ['put', '/api/app/scopes/scope-1', { targets: [{ type: 'domain', value: 'a.test' }] }, 'targets'],
    ['put', '/api/app/scopes/scope-1', { exclusions: { add: [{ type: 'url', value: 'a.test' }] } }, 'exclusions.add.0.type'],
    ['put', '/api/app/scopes/scope-1', { mission: 'x'.repeat(2_001) }, 'at most 2,000 characters'],
    ['post', '/api/app/scopes/scope-1/verify', {}, 'Say which target to verify'],
    ['post', '/api/app/scopes/scope-1/verify', { targetId: 'target-1', method: 'trust me' }, 'method'],
  ] as const)('refuses %s %s with %j', async (method, path, body, message) => {
    const app = express().use(express.json()).use('/api/app/scopes', createScopesRouter());

    const response = await request(app)[method](path).send(body);

    expect(response.status).toBe(400);
    expect(response.body.userMessage).toContain(message);
    expect(scopeServiceMocks.create).not.toHaveBeenCalled();
    expect(scopeServiceMocks.addTarget).not.toHaveBeenCalled();
    expect(scopeServiceMocks.verifyTarget).not.toHaveBeenCalled();
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('removes a target once: a second time there is nothing to remove, or to write down', async () => {
    const app = express().use(express.json()).use('/api/app/scopes', createScopesRouter());
    scopeServiceMocks.removeTarget
      .mockResolvedValueOnce({ id: 'target-1', type: 'domain', value: 'example.com', verified: true })
      .mockResolvedValueOnce(null);

    await request(app).delete('/api/app/scopes/scope-1/targets/target-1').expect(204);
    await request(app).delete('/api/app/scopes/scope-1/targets/target-1').expect(404);

    expect(auditLog).toHaveBeenCalledTimes(1);
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'scope.target_removed',
      changes: { before: { scopeId: 'scope-1', type: 'domain', value: 'example.com', verified: true } },
    }));
  });

  it('returns scope detail including access material count', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).get('/api/app/scopes/scope-1');

    expect(response.status).toBe(200);
    expect(response.body.scope.accessMaterialCount).toBe(2);
  });

  it('lists access materials for the scope', async () => {
    accessMaterialServiceMocks.listForScope.mockResolvedValue([
      {
        id: 'material-1',
        scopeId: 'scope-1',
        kind: 'custom_header',
        label: 'Admin Header',
        username: null,
        headerName: 'X-Admin-Key',
        notes: null,
        appliesToHosts: ['api.example.com'],
        lastUsedAt: null,
        createdAt: new Date('2026-04-03T10:00:00.000Z'),
        updatedAt: new Date('2026-04-03T10:00:00.000Z'),
      },
    ]);

    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app).get('/api/app/scopes/scope-1/access-materials');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(accessMaterialServiceMocks.listForScope).toHaveBeenCalledWith('org-1', 'scope-1');
  });

  it('creates access material', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app)
      .post('/api/app/scopes/scope-1/access-materials')
      .send({
        kind: 'bearer_token',
        label: 'Staging API',
        token: 'secret-token',
        appliesToHosts: ['api.example.com'],
      });

    expect(response.status).toBe(201);
    expect(response.body.label).toBe('Staging API');
    expect(accessMaterialServiceMocks.createForScope).toHaveBeenCalledWith({
      orgId: 'org-1',
      scopeId: 'scope-1',
      actorUserId: 'user-1',
      input: {
        kind: 'bearer_token',
        label: 'Staging API',
        token: 'secret-token',
        appliesToHosts: ['api.example.com'],
      },
    });
  });

  it('allows adding another authorized target to a scope', async () => {
    scopeServiceMocks.addTarget.mockResolvedValueOnce({
      id: 'target-2',
      scopeId: 'scope-1',
      type: 'domain',
      value: 'api.example.com',
      verified: false,
      verificationMethod: 'dns_txt',
      verificationToken: 'verify-token-2',
      verifiedAt: null,
    });

    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app)
      .post('/api/app/scopes/scope-1/targets')
      .send({
        type: 'domain',
        value: 'api.example.com',
        authorization: { accepted: true },
      });

    expect(response.status).toBe(201);
    expect(response.body.value).toBe('api.example.com');
  });

  it('passes verificationMethod through when adding a target', async () => {
    scopeServiceMocks.addTarget.mockResolvedValueOnce({
      id: 'target-2',
      scopeId: 'scope-1',
      type: 'domain',
      value: 'api.example.com',
      verified: false,
      verificationMethod: 'http_well_known',
      verificationToken: 'verify-token-2',
      verifiedAt: null,
    });

    const app = express();
    app.use(express.json());
    app.use('/api/app/scopes', createScopesRouter());

    const response = await request(app)
      .post('/api/app/scopes/scope-1/targets')
      .send({
        type: 'domain',
        value: 'api.example.com',
        verificationMethod: 'http_well_known',
        authorization: { accepted: true },
      });

    expect(response.status).toBe(201);
    expect(scopeServiceMocks.addTarget).toHaveBeenCalledWith('scope-1', {
      type: 'domain',
      value: 'api.example.com',
      verificationMethod: 'http_well_known',
    });
    expect(response.body.verificationMethod).toBe('http_well_known');
  });
});
