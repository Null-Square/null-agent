import { Router } from 'express';
import { createAgentRepositories } from '@/app/services/agent/agentRepositories';
import type { AgentApiServices } from '@/app/services/agent/types';
import { authMiddleware } from '@/shared/middleware/auth.middleware';
import { db } from '@/db/client';
import { AuditService } from '@/domains/security-ops/audit/AuditService';
import { OrganizationService } from '@/domains/security-ops/organization/OrganizationService';
import { RunnerService, type RunnerDetail, type RunnerSummary } from '@/domains/security-ops/runners/RunnerService';
import { cancelEachRun, cancelRun } from '@/domains/security-ops/runs/cancelLiveRunSessions';
import { RunService } from '@/domains/security-ops/runs/RunService';
import { ScopeService } from '@/domains/security-ops/scopes/ScopeService';
import { requireCapability } from '@/interfaces/http/middleware/requireCapability';
import {
  requirePrimaryOrgContext,
  requireRunnerOrgContext,
} from '@/interfaces/http/middleware/orgContext';
import { AppError, ERROR_CODES, sendApiError, sendRouteError } from '@/shared/errors';
import { auditRequest } from './auditRequest';
import { organizationOfRequest } from './organizationOfRequest';

const toIso = (value: Date | null | undefined): string | null =>
  value instanceof Date ? value.toISOString() : (value ?? null);

const serializeRunner = (runner: RunnerSummary) => ({
  ...runner,
  lastHeartbeatAt: toIso(runner.lastHeartbeatAt),
  createdAt: toIso(runner.createdAt),
  updatedAt: toIso(runner.updatedAt),
});

const serializeRunnerDetail = (runner: RunnerDetail) => ({
  ...serializeRunner(runner),
  recentRuns: runner.recentRuns.map((run) => ({
    ...run,
    startedAt: toIso(run.startedAt),
    completedAt: toIso(run.completedAt),
    createdAt: toIso(run.createdAt),
    updatedAt: toIso(run.updatedAt),
  })),
});

const resolveRunnerApiUrl = (req: { protocol: string; get: (name: string) => string | undefined }): string => {
  const detectedOrigin = `${req.protocol}://${req.get('host') ?? 'localhost:3001'}`;
  const apiUrl = process.env.RUNNER_API_URL ?? process.env.API_URL ?? detectedOrigin;

  let parsed: URL;
  try {
    parsed = new URL(apiUrl);
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_INVALID_FORMAT,
      'Runner API URL must be a valid absolute URL',
    );
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_INVALID_FORMAT,
      'Runner API URL must use http or https protocol',
    );
  }

  if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
    throw new AppError(
      ERROR_CODES.VALIDATION_INVALID_FORMAT,
      'Runner API URL must use https in production',
    );
  }

  return parsed.toString().replace(/\/$/, '');
};

export function createRunnersRouter(deps: { services?: AgentApiServices } = {}): Router {
  const router = Router();
  const orgService = new OrganizationService(db);
  const runnerService = new RunnerService(db);
  const runService = new RunService(db, orgService, new ScopeService(db));
  const auditService = new AuditService(db);

  router.use(authMiddleware);

  const getOrgId = organizationOfRequest(orgService);

  router.get('/', async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const { status, type } = req.query as Record<string, string | undefined>;
      const rows = await runnerService.listRunners(orgId, { status, type });
      res.json(rows.map(serializeRunner));
    } catch (error) {
      sendRouteError(res, error, 'Failed to list runners');
    }
  });

  router.post('/', requirePrimaryOrgContext, requireCapability('runners.admin'), async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const { name, type, platform, architecture } = req.body as {
        name?: string;
        type?: string;
        platform?: string;
        architecture?: string;
      };

      if (!name?.trim()) {
        return sendApiError(res, {
          code: ERROR_CODES.VALIDATION_MISSING_REQUIRED,
          message: 'name is required',
        });
      }
      if (type === 'cloud') {
        return sendApiError(res, {
          code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
          message: 'Cloud runners are no longer user-configurable. External scopes execute directly.',
        });
      }

      const apiUrl = resolveRunnerApiUrl(req);

      const deployed = await runnerService.deployRunner(orgId, {
        name,
        type,
        platform,
        architecture,
        apiUrl,
      });

      await auditRequest(auditService, req, orgId, {
        action: 'runner.deployed',
        resourceType: 'runner',
        resourceId: deployed.runner.id,
        changes: {
          after: {
            name: deployed.runner.name,
            type: deployed.runner.type,
            platform: deployed.runner.platform,
            architecture: deployed.runner.architecture,
            status: deployed.runner.status,
          },
        },
      });

      res.status(201).json({
        ...deployed,
        runner: serializeRunner(deployed.runner),
      });
    } catch (error) {
      sendRouteError(res, error, 'Failed to deploy runner');
    }
  });

  router.get('/:id([0-9a-fA-F-]{36})', async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const detail = await runnerService.getRunner(orgId, req.params.id);
      res.json(serializeRunnerDetail(detail));
    } catch (error) {
      sendRouteError(res, error, 'Failed to get runner');
    }
  });

  router.delete(
    '/:id([0-9a-fA-F-]{36})',
    requireRunnerOrgContext(),
    requireCapability('runners.admin'),
    async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const existing = await runnerService.getRunner(orgId, req.params.id);
      // Without this runner they could only wait forever.
      const unfinishedRunIds = await runnerService.listUnfinishedRunIds(orgId, req.params.id);
      const { sessionRepository } = createAgentRepositories();
      await cancelEachRun(unfinishedRunIds, (runId) => cancelRun({
        organizationId: orgId,
        runId,
        runService,
        services: deps.services,
        sessionRepository,
        caller: 'runners.router.delete',
      }));
      await runnerService.deleteRunner(orgId, req.params.id);

      await auditRequest(auditService, req, orgId, {
        action: 'runner.deleted',
        resourceType: 'runner',
        resourceId: req.params.id,
        changes: {
          before: {
            name: existing.name,
            type: existing.type,
            status: existing.status,
            assignedScopes: existing.assignedScopes,
          },
        },
        metadata: { assessmentsStopped: unfinishedRunIds.length },
      });

      res.status(204).end();
    } catch (error) {
      sendRouteError(res, error, 'Failed to delete runner');
    }
    },
  );

  router.put(
    '/:id([0-9a-fA-F-]{36})/scopes',
    requireRunnerOrgContext(),
    requireCapability('runners.manage'),
    async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const { scopeIds } = req.body as { scopeIds?: string[] };
      if (!Array.isArray(scopeIds)) {
        return sendApiError(res, {
          code: ERROR_CODES.VALIDATION_MISSING_REQUIRED,
          message: 'scopeIds must be an array',
        });
      }

      const before = await runnerService.getRunner(orgId, req.params.id);
      const detail = await runnerService.updateScopeAssignments(orgId, req.params.id, scopeIds);

      await auditRequest(auditService, req, orgId, {
        action: 'runner.scope_assignments_updated',
        resourceType: 'runner',
        resourceId: req.params.id,
        changes: {
          before: { scopeIds: before.assignedScopes },
          after: { scopeIds: detail.assignedScopes },
        },
      });

      res.json(serializeRunnerDetail(detail));
    } catch (error) {
      sendRouteError(res, error, 'Failed to update scope assignments');
    }
    },
  );

  router.post(
    '/:id([0-9a-fA-F-]{36})/rotate-token',
    requireRunnerOrgContext(),
    requireCapability('runners.admin'),
    async (req, res) => {
    try {
      const orgId = await getOrgId(req);
      const apiUrl = resolveRunnerApiUrl(req);

      const token = await runnerService.rotateToken(orgId, req.params.id, apiUrl);

      await auditRequest(auditService, req, orgId, {
        action: 'runner.token_rotated',
        resourceType: 'runner',
        resourceId: req.params.id,
        changes: {
          after: { rotatedAt: new Date().toISOString() },
        },
      });

      res.json(token);
    } catch (error) {
      sendRouteError(res, error, 'Failed to rotate runner token');
    }
    },
  );

  return router;
}
