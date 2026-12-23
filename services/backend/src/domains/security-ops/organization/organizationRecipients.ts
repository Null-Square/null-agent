import { and, eq, inArray } from 'drizzle-orm';

import type { DatabaseClient } from '@/db/client';
import { organizationMembers } from '@/db/schema';

/**
 * Who hears about news nobody asked for: an exposure, a proof of ownership that went missing.
 *
 * Admins and leads only. Such news has no reporter, so there is no natural recipient, and a member
 * who cannot act on it would only be told about somebody else's decision.
 */
export const organizationRecipients = async (
  db: DatabaseClient,
  organizationId: string,
): Promise<string[]> => {
  const rows = await db
    .select({ userId: organizationMembers.userId })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, organizationId),
        inArray(organizationMembers.role, ['admin', 'owner', 'lead']),
      ),
    );
  return rows.map((row) => row.userId);
};
