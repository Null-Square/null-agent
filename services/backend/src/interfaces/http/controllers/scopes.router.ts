import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { TARGET_VERIFICATION_STATEMENT } from '@null-ai/contracts';
import { authMiddleware } from '@/shared/middleware/auth.middleware';
import { createAgentRepositories } from '@/app/services/agent/agentRepositories';
import type { AgentApiServices } from '@/app/services/agent/types';
import { db } from '@/db/client';
import { inventoryNotes } from '@/db/schema';
import { AuditService } from '@/domains/security-ops/audit/AuditService';
import { OrganizationService } from '@/domains/security-ops/organization/OrganizationService';
import { cancelRun } from '@/domains/security-ops/runs/cancelLiveRunSessions';
import { RunService } from '@/domains/security-ops/runs/RunService';
import { ScopeArchiveService } from '@/domains/security-ops/scopes/ScopeArchiveService';
import { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import { ScopeBoundaryService } from '@/domains/security-ops/scopes/ScopeBoundaryService';
import { ScopeAccessMaterialService } from '@/domains/security-ops/scopes/ScopeAccessMaterialService';
import { ScopeAuthorizationRecorder } from '@/domains/security-ops/scopes/ScopeAuthorizationRecorder';
import {
  CodeSourceService,
  toPublicCodeSource,
} from '@/domains/security-ops/code-sources/CodeSourceService';
import {
  AddTargetBodySchema,
  CodeSourceBodySchema,
  CreateScopeBodySchema,
  UpdateScopeBodySchema,
  VerifyTargetBodySchema,
} from './scopes.schemas';
import { auditRequest } from './auditRequest';
import { organizationOfRequest } from './organizationOfRequest';
import {
  SCOPE_AUTHORIZATION_STATEMENT,
  SCOPE_AUTHORIZATION_STATEMENT_VERSION,
} from '@/domains/security-ops/scopes/scopeAuthorization';
import {
  ScopeDocumentService,
  SCOPE_DOCUMENT_UPLOAD_MAX_BYTES,
} from '@/domains/security-ops/setup/ScopeDocumentService';
import { requireCapability } from '@/interfaces/http/middleware/requireCapability';
import {
  requireScopeOrgContext,
} from '@/interfaces/http/middleware/orgContext';
import {
  ERROR_CODES,
  notFound,
  parseInput,
  sendApiError,
  sendInvalidRequest,
  sendRouteError,
  uploadRefusal,
} from '@/shared/errors';
import { rateLimit } from '@/shared/ratelimit';
import { and, desc, eq, isNull } from 'drizzle-orm';

const orgService = new OrganizationService(db);
const scopeService = new ScopeService(db);
const scopeAccessMaterialService = new ScopeAccessMaterialService(db);
const scopeDocumentService = new ScopeDocumentService(db);
const codeSourceService = new CodeSourceService(db);
const auditService = new AuditService(db);
const scopeDocumentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: SCOPE_DOCUMENT_UPLOAD_MAX_BYTES,
    files: 1,
  },
});
const targetVerificationLimit = rateLimit({
  name: 'scopes:target-verification',
  max: 30,
  windowMs: 10 * 60_000,
  keyGenerator: (req) => {
    const authenticated = req as Request & {
      organizationId?: string;
      user?: { id?: string };
    };
    return `${authenticated.organizationId ?? 'no-org'}:${authenticated.user?.id ?? req.ip ?? 'anonymous'}`;
  },
});
const firstString = (value: unknown): string | undefined => {
  if (Array.isArray(value)) return firstString(value[0]);
  return typeof value === 'string' ? value : undefined;
};

const runScopeDocumentUpload = (req: Request, res: Response): Promise<void> =>
  new Promise((resolve, reject) => {
    scopeDocumentUpload.single('file')(req, res, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });

const buildAccessMaterialAuditSnapshot = (material: {
  id: string;
  kind: string;
  label: string;
  username: string | null;
  headerName: string | null;
  notes: string | null;
  appliesToHosts: string[];
  lastUsedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}) => ({
  id: material.id,
  kind: material.kind,
  label: material.label,
  username: material.username,
  headerName: material.headerName,
  notes: material.notes,
  appliesToHosts: material.appliesToHosts,
  lastUsedAt: material.lastUsedAt,
  createdAt: material.createdAt,
  updatedAt: material.updatedAt,
});

const buildScopeDocumentAuditSnapshot = (document: {
  id: string;
  kind: string;
  fileName: string;
  mimeType: string | null;
  byteSize: number;
  sha256: string;
  parseStatus: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}) => ({
  id: document.id,
  kind: document.kind,
  fileName: document.fileName,
  mimeType: document.mimeType,
  byteSize: document.byteSize,
  sha256: document.sha256,
  parseStatus: document.parseStatus,
  createdAt: document.createdAt,
  updatedAt: document.updatedAt,
});

type ScopesRouterDeps = {
  services?: AgentApiServices;
};

export function createScopesRouter(deps: ScopesRouterDeps = {}): Router {
  const router = Router();
  const runService = new RunService(db, orgService, scopeService);
  const scopeArchiveService = new ScopeArchiveService(db, ({ organizationId, runId }) => cancelRun({
    organizationId,
    runId,
    runService,
    services: deps.services,
    sessionRepository: createAgentRepositories().sessionRepository,
    caller: 'scopes.router.archive',
  }));

  router.use(authMiddleware);

  const getOrgId = organizationOfRequest(orgService);

  async function ensureScopeOwned(req: { user?: { id: string }; organizationId?: string }, scopeId: string): Promise<string> {
    const orgId = await getOrgId(req);
    await scopeService.getById(orgId, scopeId);
    return orgId;
  }

  // GET /api/app/scopes — the scopes in use; ?include=archived adds the archived ones
  router.get('/', async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const list = await scopeService.list(orgId, { includeArchived: req.query.include === 'archived' });
      res.json(list);
    } catch (error) {
      sendRouteError(res, error, 'Failed to list scopes');
    }
  });

  // POST /api/app/scopes — create scope
  router.post('/', requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const actorId = req.user?.id ?? null;
      const { targets, authorization, ...details } = parseInput(CreateScopeBodySchema, req.body);

      /* Create the scope, its targets and the customer's statement in one
         transaction. Onboarding previously issued create-then-addTarget as two
         requests, which is why the wizard carries `resumableEmptyScope`: a
         failure between them left a scope with no target. */
      const scope = await db.transaction(async (rawTx) => {
        const tx = rawTx as unknown as typeof db;
        const txScopeService = new ScopeService(tx);
        const created = await txScopeService.create(orgId, details);

        const createdTargets = [];
        for (const target of targets) {
          createdTargets.push(await txScopeService.addTarget(created.id, target));
        }

        if (authorization?.accepted && actorId) {
          const recorder = new ScopeAuthorizationRecorder(tx);
          await recorder.record({
            organizationId: orgId,
            scopeId: created.id,
            actorId,
            trigger: 'scope_created',
            contract: await recorder.readContract(created.id),
          });
        }

        /* Returned so the caller need not re-query to learn the target it just asked for. */
        return { ...created, targets: createdTargets };
      });

      await auditRequest(auditService, req, orgId, {
        action: 'scope.created',
        resourceType: 'scope',
        resourceId: scope.id,
        changes: {
          after: {
            name: scope.name,
            executionNetwork: scope.executionNetwork,
            mission: scope.mission,
            impactTolerance: scope.impactTolerance,
            complianceFrameworks: scope.complianceFrameworks,
            status: scope.status,
            targets: scope.targets.map(({ type, value, verified }) => ({ type, value, verified })),
          },
        },
      });

      res.status(201).json(scope);
    } catch (error) {
      sendRouteError(res, error, 'Failed to create scope');
    }
  });

  // GET /api/app/scopes/:id — get scope detail
  router.get('/:id', async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const detail = await scopeService.getById(orgId, req.params.id);
      res.json(detail);
    } catch (error) {
      sendRouteError(res, error, 'Failed to get scope');
    }
  });

  /* The granular exclusion routes are gone. The scope page stages exclusion
     edits and commits them through PUT /:id, which applies them in the same
     transaction as the rest of the boundary and runs the widening check over
     the result. The DELETE route recorded a statement but never demanded one,
     so it was the one way to widen a scope without being asked. */

  /* The scope's code source: one folder or one git URL. CodeSourceService
     owns the row and the clone; these routes only translate HTTP. */
  const auditCodeSource = (
    req: Request,
    orgId: string,
    action: string,
    changes: { before?: unknown; after?: unknown },
  ) =>
    auditRequest(auditService, req, orgId, {
      action,
      resourceType: 'scope',
      resourceId: req.params.id,
      changes,
    });

  router.get('/:id/code-source', requireScopeOrgContext(), requireCapability('scopes.read'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      res.json({ codeSource: toPublicCodeSource(await codeSourceService.getForScope(orgId, req.params.id)) });
    } catch (error) {
      sendRouteError(res, error, 'Failed to read code source', { scopeId: req.params.id });
    }
  });

  router.put('/:id/code-source', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const parsed = CodeSourceBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendInvalidRequest(res, parsed.error);
      }
      const before = toPublicCodeSource(await codeSourceService.getForScope(orgId, req.params.id));
      const codeSource = toPublicCodeSource(await codeSourceService.put(orgId, req.params.id, parsed.data));
      await auditCodeSource(req, orgId, 'scope.code_source.set', { before, after: codeSource });
      res.status(codeSource?.status === 'cloning' ? 202 : 200).json({ codeSource });
    } catch (error) {
      sendRouteError(res, error, 'Failed to set code source', { scopeId: req.params.id });
    }
  });

  router.delete('/:id/code-source', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const removed = toPublicCodeSource(await codeSourceService.remove(orgId, req.params.id));
      if (removed) {
        await auditCodeSource(req, orgId, 'scope.code_source.removed', { before: removed });
      }
      res.status(204).end();
    } catch (error) {
      sendRouteError(res, error, 'Failed to remove code source', { scopeId: req.params.id });
    }
  });

  router.post('/:id/code-source/refresh', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const codeSource = toPublicCodeSource(await codeSourceService.refresh(orgId, req.params.id));
      await auditCodeSource(req, orgId, 'scope.code_source.refreshed', { after: codeSource });
      res.status(codeSource?.status === 'cloning' ? 202 : 200).json({ codeSource });
    } catch (error) {
      sendRouteError(res, error, 'Failed to refresh code source', { scopeId: req.params.id });
    }
  });

  router.get('/:id/documents', requireScopeOrgContext(), requireCapability('scopes.read'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const documents = await scopeDocumentService.listForScope(orgId, req.params.id);
      res.json({ documents });
    } catch (error) {
      sendRouteError(res, error, 'Failed to list scope documents', { scopeId: req.params.id });
    }
  });

  router.post('/:id/documents', requireScopeOrgContext(), requireCapability('context.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const actorId = req.user?.id ?? null;
      if (!req.is('multipart/form-data')) {
        return sendApiError(res, {
          code: ERROR_CODES.VALIDATION_INVALID_FORMAT,
          message: 'Scope document upload requires multipart/form-data',
        });
      }

      await runScopeDocumentUpload(req, res);
      const uploadRequest = req as Request & { file?: Express.Multer.File };
      if (!uploadRequest.file) {
        return sendApiError(res, {
          code: ERROR_CODES.VALIDATION_MISSING_REQUIRED,
          message: 'Scope document upload requires a file',
        });
      }

      const document = await scopeDocumentService.createFromUpload({
        organizationId: orgId,
        scopeId: req.params.id,
        uploadedByUserId: actorId,
        kind: firstString((req.body as Record<string, unknown> | undefined)?.kind) ?? 'other',
        file: uploadRequest.file,
      });

      await auditRequest(auditService, req, orgId, {
        action: 'scope.document.created',
        resourceType: 'scope_document',
        resourceId: document.id,
        changes: {
          after: buildScopeDocumentAuditSnapshot(document),
        },
      });

      res.status(201).json({ document });
    } catch (error) {
      sendRouteError(res, uploadRefusal(error, SCOPE_DOCUMENT_UPLOAD_MAX_BYTES) ?? error, 'Failed to upload scope document', {
        scopeId: req.params.id,
      });
    }
  });

  router.delete('/:id/documents/:documentId', requireScopeOrgContext(), requireCapability('context.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const document = await scopeDocumentService.deleteForScope({
        organizationId: orgId,
        scopeId: req.params.id,
        documentId: req.params.documentId,
      });

      await auditRequest(auditService, req, orgId, {
        action: 'scope.document.deleted',
        resourceType: 'scope_document',
        resourceId: document.id,
        changes: {
          before: buildScopeDocumentAuditSnapshot(document),
        },
      });

      res.status(204).send();
    } catch (error) {
      sendRouteError(res, error, 'Failed to delete scope document', { scopeId: req.params.id, documentId: req.params.documentId });
    }
  });

  /* Read-only history for the scope page.
     Returns no status, no `current` flag and no staleness reason, so there is
     nothing here a client could turn back into a gate. */
  router.get('/:id/authorization-history', requireScopeOrgContext(), requireCapability('scopes.read'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const recorder = new ScopeAuthorizationRecorder(db);
      const [events, lastContract, currentContract] = await Promise.all([
        recorder.history(orgId, req.params.id),
        recorder.lastAuthorizedContract(orgId, req.params.id),
        recorder.readContract(req.params.id),
      ]);
      res.json({
        events,
        statement: {
          version: SCOPE_AUTHORIZATION_STATEMENT_VERSION,
          text: SCOPE_AUTHORIZATION_STATEMENT,
        },
        /* What the customer would be agreeing to if they saved right now. The
           client uses this to decide whether to render the checkbox — it is a
           form-shaping hint, never an execution condition. */
        currentContract,
        lastAuthorizedContract: lastContract,
      });
    } catch (error) {
      sendRouteError(res, error, 'Failed to read authorization history', { scopeId: req.params.id });
    }
  });

  router.get('/:id/access-materials', requireScopeOrgContext(), requireCapability('credentials.read'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const materials = await scopeAccessMaterialService.listForScope(orgId, req.params.id);
      res.json(materials);
    } catch (error) {
      sendRouteError(res, error, 'Failed to list access materials', { scopeId: req.params.id });
    }
  });

  router.post('/:id/access-materials', requireScopeOrgContext(), requireCapability('credentials.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const actorId = req.user?.id ?? null;
      const material = await scopeAccessMaterialService.createForScope({
        orgId,
        scopeId: req.params.id,
        actorUserId: actorId,
        input: req.body,
      });

      await auditRequest(auditService, req, orgId, {
        action: 'scope.access_material.created',
        resourceType: 'scope_access_material',
        resourceId: material.id,
        changes: {
          after: buildAccessMaterialAuditSnapshot(material),
        },
      });

      res.status(201).json(material);
    } catch (error) {
      sendRouteError(res, error, 'Failed to create access material', { scopeId: req.params.id });
    }
  });

  router.put('/:id/access-materials/:materialId', requireScopeOrgContext(), requireCapability('credentials.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const actorId = req.user?.id ?? null;
      const before = await scopeAccessMaterialService
        .listForScope(orgId, req.params.id)
        .then((rows) => rows.find((row) => row.id === req.params.materialId) ?? null);
      const material = await scopeAccessMaterialService.updateForScope({
        orgId,
        scopeId: req.params.id,
        materialId: req.params.materialId,
        actorUserId: actorId,
        input: req.body,
      });

      await auditRequest(auditService, req, orgId, {
        action: 'scope.access_material.updated',
        resourceType: 'scope_access_material',
        resourceId: material.id,
        changes: {
          before: before ? buildAccessMaterialAuditSnapshot(before) : null,
          after: buildAccessMaterialAuditSnapshot(material),
        },
      });

      res.json(material);
    } catch (error) {
      sendRouteError(res, error, 'Failed to update access material', { scopeId: req.params.id, materialId: req.params.materialId });
    }
  });

  router.delete('/:id/access-materials/:materialId', requireScopeOrgContext(), requireCapability('credentials.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const before = await scopeAccessMaterialService
        .listForScope(orgId, req.params.id)
        .then((rows) => rows.find((row) => row.id === req.params.materialId) ?? null);
      await scopeAccessMaterialService.deleteForScope({
        orgId,
        scopeId: req.params.id,
        materialId: req.params.materialId,
      });

      if (before) {
        await auditRequest(auditService, req, orgId, {
          action: 'scope.access_material.deleted',
          resourceType: 'scope_access_material',
          resourceId: before.id,
          changes: {
            before: buildAccessMaterialAuditSnapshot(before),
          },
        });
      }

      res.status(204).send();
    } catch (error) {
      sendRouteError(res, error, 'Failed to delete access material', { scopeId: req.params.id, materialId: req.params.materialId });
    }
  });

  // GET /api/app/scopes/:id/plan — latest scope-level pentest plan note
  router.get('/:id/plan', async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);

      const [plan] = await db
        .select()
        .from(inventoryNotes)
        .where(
          and(
            eq(inventoryNotes.organizationId, orgId),
            eq(inventoryNotes.scopeId, req.params.id),
            eq(inventoryNotes.ntype, 'pentest.plan'),
            isNull(inventoryNotes.assetId),
          ),
        )
        .orderBy(desc(inventoryNotes.lastSeenAt), desc(inventoryNotes.createdAt))
        .limit(1);

      res.json({ plan: plan ?? null });
    } catch (error) {
      sendRouteError(res, error, 'Failed to get scope plan');
    }
  });

  // PUT /api/app/scopes/:id — update scope
  router.put('/:id', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const actorId = req.user?.id ?? null;
      const { targets, exclusions, authorization, ...details } = parseInput(UpdateScopeBodySchema, req.body);
      const before = await scopeService.getById(orgId, req.params.id);
      if (exclusions.add.length > 0 && !actorId) {
        return sendApiError(res, {
          code: ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS,
          message: 'Authentication is required',
          status: 401,
        });
      }

      /* Apply the revision, its boundary edits and its statement together. The
         widening check runs against the post-write contract inside the
         transaction, so what is validated is what is actually committed. */
      const saved = await db.transaction(async (rawTx) => {
        const tx = rawTx as unknown as typeof db;
        const recorder = new ScopeAuthorizationRecorder(tx);
        const txScopeService = new ScopeService(tx);
        const applied = await txScopeService.update(orgId, req.params.id, details);

        /* Removals first: dropping a root and adding a narrower one in the same
           Save should not collide on the way through. */
        const removedTargets = [];
        for (const targetId of targets.remove) {
          const removed = await txScopeService.removeTarget(req.params.id, targetId);
          if (removed) removedTargets.push(removed);
        }
        const addedTargets = [];
        for (const target of targets.add) {
          addedTargets.push(await txScopeService.addTarget(req.params.id, target));
        }

        const txBoundaryService = new ScopeBoundaryService(tx);
        const removedExclusions = [];
        for (const exclusionId of exclusions.remove) {
          removedExclusions.push(await txBoundaryService.removeExclusion({
            organizationId: orgId,
            scopeId: req.params.id,
            exclusionId,
          }));
        }
        const addedExclusions = [];
        for (const exclusion of exclusions.add) {
          addedExclusions.push(await txBoundaryService.addExclusion({
            organizationId: orgId,
            scopeId: req.params.id,
            type: exclusion.type,
            value: exclusion.value,
            userId: actorId as string,
          }));
        }

        const nextContract = await recorder.readContract(req.params.id);
        const accepted = authorization?.accepted === true;
        await recorder.assertStatementCoversChange({
          organizationId: orgId,
          scopeId: req.params.id,
          nextContract,
          statementAccepted: accepted,
        });

        if (accepted && actorId) {
          await recorder.record({
            organizationId: orgId,
            scopeId: req.params.id,
            actorId,
            trigger: 'scope_updated',
            contract: nextContract,
          });
        }

        return { applied, addedTargets, removedTargets, removedExclusions, addedExclusions };
      });
      const updated = saved.applied;

      /* One audit row per thing that moved, using the same actions the granular
         routes write, so the trail does not depend on which screen was used. */
      const targetEntry = (target: { type: string; value: string; verified: boolean }) => ({
        scopeId: req.params.id,
        type: target.type,
        value: target.value,
        verified: target.verified,
      });
      const boundaryAudits = [
        ...saved.addedTargets.map((target) => ({
          action: 'scope.target_added',
          resourceType: 'scope_target',
          resourceId: target.id,
          changes: { after: targetEntry(target) },
        })),
        ...saved.removedTargets.map((target) => ({
          action: 'scope.target_removed',
          resourceType: 'scope_target',
          resourceId: target.id,
          changes: { before: targetEntry(target) },
        })),
        ...saved.addedExclusions.map((exclusion) => ({
          action: 'scope.exclusion.created',
          resourceType: 'scope_exclusion',
          resourceId: exclusion.id,
          changes: { after: { type: exclusion.type, value: exclusion.value } },
        })),
        ...saved.removedExclusions.map((exclusion) => ({
          action: 'scope.exclusion.deleted',
          resourceType: 'scope_exclusion',
          resourceId: exclusion.id,
          changes: { before: { type: exclusion.type, value: exclusion.value } },
        })),
      ];
      for (const entry of boundaryAudits) {
        await auditRequest(auditService, req, orgId, entry);
      }

      await auditRequest(auditService, req, orgId, {
        action: 'scope.updated',
        resourceType: 'scope',
        resourceId: req.params.id,
        changes: {
          before: {
            name: before.scope.name,
            executionNetwork: before.scope.executionNetwork,
            mission: before.scope.mission,
            impactTolerance: before.scope.impactTolerance,
            complianceFrameworks: before.scope.complianceFrameworks,
          },
          after: {
            name: updated.name,
            executionNetwork: updated.executionNetwork,
            mission: updated.mission,
            impactTolerance: updated.impactTolerance,
            complianceFrameworks: updated.complianceFrameworks,
          },
        },
      });

      res.json(updated);
    } catch (error) {
      sendRouteError(res, error, 'Failed to update scope');
    }
  });

  // DELETE /api/app/scopes/:id — archive scope: nothing it found is deleted, nothing in it is tested
  router.delete('/:id', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const before = await scopeService.getById(orgId, req.params.id);
      const result = await scopeArchiveService.archive(orgId, req.params.id);

      await auditRequest(auditService, req, orgId, {
        action: 'scope.archived',
        resourceType: 'scope',
        resourceId: req.params.id,
        changes: {
          before: {
            name: before.scope.name,
            status: before.scope.status,
          },
          after: {
            status: 'archived',
            ...result,
          },
        },
      });

      res.json(result);
    } catch (error) {
      sendRouteError(res, error, 'Failed to archive scope');
    }
  });

  // POST /api/app/scopes/:id/restore — bring an archived scope back; its automations stay off
  router.post('/:id/restore', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const before = await scopeService.getById(orgId, req.params.id);
      await scopeArchiveService.restore(orgId, req.params.id);

      await auditRequest(auditService, req, orgId, {
        action: 'scope.restored',
        resourceType: 'scope',
        resourceId: req.params.id,
        changes: { before: { status: before.scope.status }, after: { status: 'active' } },
      });

      res.status(204).end();
    } catch (error) {
      sendRouteError(res, error, 'Failed to restore scope');
    }
  });

  // GET /api/app/scopes/:id/targets — list targets for scope
  router.get('/:id/targets', async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const detail = await scopeService.getById(orgId, req.params.id);
      res.json(detail.targets);
    } catch (error) {
      sendRouteError(res, error, 'Failed to list targets');
    }
  });

  // POST /api/app/scopes/:id/targets — add target
  router.post('/:id/targets', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const actorId = req.user?.id ?? null;
      const { authorization, ...input } = parseInput(AddTargetBodySchema, req.body);
      /* Adding a root widens the boundary, so it carries its own statement. */
      const target = await db.transaction(async (rawTx) => {
        const tx = rawTx as unknown as typeof db;
        const recorder = new ScopeAuthorizationRecorder(tx);
        const added = await new ScopeService(tx).addTarget(req.params.id, input);

        const nextContract = await recorder.readContract(req.params.id);
        const accepted = authorization?.accepted === true;
        await recorder.assertStatementCoversChange({
          organizationId: orgId,
          scopeId: req.params.id,
          nextContract,
          statementAccepted: accepted,
        });

        if (accepted && actorId) {
          await recorder.record({
            organizationId: orgId,
            scopeId: req.params.id,
            actorId,
            trigger: 'target_added',
            contract: nextContract,
          });
        }

        return added;
      });

      await auditRequest(auditService, req, orgId, {
        action: 'scope.target_added',
        resourceType: 'scope_target',
        resourceId: target.id,
        changes: {
          after: {
            scopeId: req.params.id,
            type: target.type,
            value: target.value,
            verified: target.verified,
          },
        },
      });

      res.status(201).json(target);
    } catch (error) {
      sendRouteError(res, error, 'Failed to add target');
    }
  });

  // DELETE /api/app/scopes/:id/targets/:targetId — remove target
  router.delete('/:id/targets/:targetId', requireScopeOrgContext(), requireCapability('scopes.manage'), async (req, res) => {
    try {
      const orgId = await ensureScopeOwned(req, req.params.id);
      const removed = await scopeService.removeTarget(req.params.id, req.params.targetId);
      if (!removed) throw notFound('Target');

      await auditRequest(auditService, req, orgId, {
        action: 'scope.target_removed',
        resourceType: 'scope_target',
        resourceId: req.params.targetId,
        changes: {
          before: {
            scopeId: req.params.id,
            type: removed.type,
            value: removed.value,
            verified: removed.verified,
          },
        },
      });

      res.status(204).end();
    } catch (error) {
      sendRouteError(res, error, 'Failed to remove target');
    }
  });

  // POST /api/app/scopes/:id/verify — look for a target's published proof
  router.post(
    '/:id/verify',
    requireScopeOrgContext(),
    requireCapability('scopes.manage'),
    targetVerificationLimit,
    async (req, res) => {
      try {
        const orgId = await ensureScopeOwned(req, req.params.id);
        const { targetId, method } = parseInput(VerifyTargetBodySchema, req.body);
        const before = await scopeService.checkVerificationStatus(req.params.id, targetId);
        const result = await scopeService.verifyTarget(req.params.id, targetId, method);

        const after = await scopeService.checkVerificationStatus(req.params.id, targetId);
        if (after.verified && after.verifiedAt?.getTime() !== before.verifiedAt?.getTime()) {
          await auditRequest(auditService, req, orgId, {
            action: 'scope.target_verified',
            resourceType: 'scope_target',
            resourceId: targetId,
            changes: {
              before: { verified: before.verified, verificationMethod: before.verificationMethod },
              after: {
                scopeId: req.params.id,
                type: after.type,
                value: after.value,
                verified: true,
                verificationMethod: after.verificationMethod,
              },
            },
            // The words under the button that was pressed, kept as they were read.
            metadata: { statement: TARGET_VERIFICATION_STATEMENT },
          });
        }
        res.json(result);
      } catch (error) {
        sendRouteError(res, error, 'Failed to verify target');
      }
    },
  );

  // GET /api/app/scopes/:id/verify-status — check target verification status
  router.get('/:id/verify-status', async (req, res) => {
    try {
      await ensureScopeOwned(req, req.params.id);
      const targetId = typeof req.query.targetId === 'string' ? req.query.targetId : undefined;
      if (!targetId) {
        return sendApiError(res, { code: ERROR_CODES.VALIDATION_MISSING_REQUIRED, message: 'targetId is required' });
      }
      const result = await scopeService.checkVerificationStatus(req.params.id, targetId);
      res.json(result);
    } catch (error) {
      sendRouteError(res, error, 'Failed to get verification status');
    }
  });

  return router;
}
