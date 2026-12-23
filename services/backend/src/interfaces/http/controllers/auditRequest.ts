import type { Request } from 'express';

import type { AuditLogInput, AuditService } from '@/domains/security-ops/audit/AuditService';
import { recordAudit } from '@/domains/security-ops/audit/recordAudit';
import { securityOpsAuditService } from '@/domains/security-ops/audit/securityOpsServices';
import { localOwner } from '@/shared/auth/localOwner';
import { resolvePrimaryOrganizationMembership } from '@/shared/auth/resolveOrgMembership';
import { logger } from '@/shared/logger';

type AuditEntry = Pick<AuditLogInput, 'action' | 'resourceType' | 'resourceId' | 'changes' | 'metadata'>;

/** Where a request came from, kept with every line it leaves in the audit log. */
export const requestOrigin = (req: Request): Record<string, unknown> => ({
  requestId: (req as Request & { requestId?: string }).requestId ?? null,
  ip: req.ip ?? null,
  userAgent: req.get('user-agent') ?? null,
});

/** One line in the audit log for something a person did through the API. */
export const auditRequest = async (
  audit: Pick<AuditService, 'log'>,
  req: Request,
  organizationId: string,
  entry: AuditEntry,
): Promise<void> => {
  const actorId = req.user?.id;
  if (!actorId) return;
  await recordAudit(audit, {
    organizationId,
    actorId,
    actorType: 'user',
    ...entry,
    metadata: { ...requestOrigin(req), ...entry.metadata },
  });
};

/** The same for a route that acts for the request's own organization. */
export const auditOwnRequest = async (req: Request, entry: AuditEntry): Promise<void> => {
  if (req.organizationId) await auditRequest(securityOpsAuditService, req, req.organizationId, entry);
};

/**
 * Whoever opens the owner's link is the owner from then on, so each use is written down with where it
 * came from. The browser already has its answer: nothing here may fail the sign-in.
 */
export const auditOwnerLinkUsed = async (req: Request): Promise<void> => {
  try {
    const owner = await localOwner();
    const { organizationId } = await resolvePrimaryOrganizationMembership(owner.id);
    await recordAudit(securityOpsAuditService, {
      organizationId,
      actorId: owner.id,
      actorType: 'user',
      action: 'owner.link_used',
      resourceType: 'user',
      resourceId: owner.id,
      metadata: requestOrigin(req),
    });
  } catch (err) {
    logger.error({ err }, '[audit] The use of the owner link could not be written down');
  }
};
