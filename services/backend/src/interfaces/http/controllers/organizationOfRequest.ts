import { AppError, ERROR_CODES } from '@/shared/errors';

interface RequestOfPerson {
  user?: { id: string };
  organizationId?: string;
}

interface PersonsOrganization {
  getForUser(userId: string): Promise<{ id: string }>;
}

/**
 * The organization a request acts for: the one its middleware resolved, else the person's own.
 */
export const organizationOfRequest =
  (organizations: PersonsOrganization) =>
  async (req: RequestOfPerson): Promise<string> => {
    if (req.organizationId) return req.organizationId;

    const userId = req.user?.id;
    if (!userId) throw new AppError(ERROR_CODES.AUTH_INVALID_SESSION, 'Not authenticated');

    const organization = await organizations.getForUser(userId);
    req.organizationId = organization.id;
    return organization.id;
  };
