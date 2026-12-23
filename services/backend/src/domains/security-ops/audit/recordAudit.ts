import { logger } from '@/shared/logger';
import type { AuditLogInput, AuditService } from './AuditService';

/**
 * One line in the audit log about something that has already happened. A line that cannot be written
 * is a fault to look at, never a reason to tell anyone that what they did has failed.
 */
export const recordAudit = async (
  audit: Pick<AuditService, 'log'>,
  entry: AuditLogInput,
): Promise<void> => {
  try {
    await audit.log(entry);
  } catch (err) {
    logger.error(
      { err, action: entry.action, resourceType: entry.resourceType, resourceId: entry.resourceId },
      '[audit] An audit line could not be written',
    );
  }
};
