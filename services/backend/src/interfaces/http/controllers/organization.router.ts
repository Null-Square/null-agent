import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '@/shared/middleware/auth.middleware';
import { requireCapability } from '@/interfaces/http/middleware/requireCapability';
import { requirePrimaryOrgContext } from '@/interfaces/http/middleware/orgContext';
import { db } from '@/db/client';
import { AuditService } from '@/domains/security-ops/audit/AuditService';
import { OrganizationService } from '@/domains/security-ops/organization/OrganizationService';
import { ERROR_CODES, parseInput, sendApiError, sendRouteError } from '@/shared/errors';
import { authorizationService } from '@/shared/auth/authorization/AuthorizationService';
import { auditRequest } from './auditRequest';

const orgService = new OrganizationService(db);
const auditService = new AuditService(db);
const MAX_ORGANIZATION_NAME_LENGTH = 120;
/* One short paragraph about the company, not a document. It was 4,000
   characters and a six-field wizard that composed a markdown file; everything
   that wizard asked beyond "what does this company do" — sensitive data, hard
   no's, escalation — is per-scope rules of engagement and lives there. */
const MAX_ORGANIZATION_BRIEF_LENGTH = 500;

const OrganizationChangesSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Give the organization a name.')
    .max(MAX_ORGANIZATION_NAME_LENGTH, `The name can have at most ${MAX_ORGANIZATION_NAME_LENGTH} characters.`)
    .optional(),
  operationalContext: z
    .string()
    .trim()
    .max(
      MAX_ORGANIZATION_BRIEF_LENGTH,
      `The description can have at most ${MAX_ORGANIZATION_BRIEF_LENGTH} characters.`,
    )
    .transform((text) => text || null)
    .nullish(),
});

export function createOrganizationRouter(): Router {
  const router = Router();

  router.use(authMiddleware);

  router.get('/me/permissions', requirePrimaryOrgContext, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId || !req.organizationId) {
        return sendApiError(res, {
          code: ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS,
          message: 'Not authenticated',
        });
      }
      const access = await authorizationService.organizationAccess(userId, req.organizationId);
      res.json({
        organizationId: req.organizationId,
        role: req.orgRole ?? null,
        roles: access.roles,
        capabilities: access.capabilities,
      });
    } catch (error) {
      sendRouteError(res, error, 'Failed to get permission snapshot');
    }
  });

  // GET /api/app/organization — current user's org
  router.get('/', async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return sendApiError(res, { code: ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS, message: 'Not authenticated' });
      }
      const org = await orgService.getForUser(userId);
      res.json(org);
    } catch (error) {
      sendRouteError(res, error, 'Failed to get org');
    }
  });

  // GET /api/app/organization/members — list org members for finding assignment
  router.get('/members', async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return sendApiError(res, {
          code: ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS,
          message: 'Not authenticated',
        });
      }
      const org = await orgService.getForUser(userId);
      const members = await orgService.listMembers(org.id);
      res.json(members);
    } catch (error) {
      sendRouteError(res, error, 'Failed to list members');
    }
  });

  // PUT /api/app/organization — update org profile
  router.put('/', requirePrimaryOrgContext, requireCapability('organization.manage'), async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return sendApiError(res, { code: ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS, message: 'Not authenticated' });
      }

      const changes = parseInput(OrganizationChangesSchema, req.body);
      const org = await orgService.getForUser(userId);
      const updated = await orgService.update(org.id, changes);

      await auditRequest(auditService, req, org.id, {
        action: 'organization.profile_updated',
        resourceType: 'organization',
        resourceId: org.id,
        changes: {
          before: {
            name: org.name,
            operationalContext: org.operationalContext,
          },
          after: {
            name: updated.name,
            operationalContext: updated.operationalContext,
          },
        },
      });

      res.json(updated);
    } catch (error) {
      sendRouteError(res, error, 'Failed to update the organization');
    }
  });

  return router;
}
