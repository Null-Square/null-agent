import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, ListEmptyState, ListPageShell } from '@null-ai/design-tokens/ui';

import { LoadError } from '@shared/ui/LoadState';
import type { OrgCapability } from '../api/types';
import { useOrgPermissions } from './PermissionsProvider';

type RouteGuardProps = {
  capability?: OrgCapability;
  /** Render if user has any of these. */
  anyOf?: OrgCapability[];
  children: ReactNode;
};

/**
 * Render the route's element only if the active user holds the capability.
 * For direct URL access to a route the user can't use, shows a "no access"
 * page instead of letting the page render and 403 on every action.
 *
 * Permissions still loading? Render children — `useOrgPermissions().has()` returns
 * false during load, but rendering a flash of access-denied while the permissions
 * fetch resolves is worse UX than letting the page mount briefly. Action-level
 * `CapabilityButton`/`PermissionGate` keep destructive controls disabled in
 * either case.
 *
 * Permissions that could not be read are not a refusal either: telling the
 * owner of the installation to ask an admin for access is the wrong answer to
 * a request that failed.
 */
export function RouteGuard({ capability, anyOf, children }: RouteGuardProps) {
  const permissions = useOrgPermissions();

  if (permissions.isLoading) return <>{children}</>;

  const allowed =
    (capability ? permissions.has(capability) : true) &&
    (anyOf ? permissions.hasAny(anyOf) : true);
  if (allowed) return <>{children}</>;

  if (permissions.error) {
    return (
      <ListPageShell title="Not loaded">
        <LoadError subject="this page" error={permissions.error} onRetry={permissions.retry} />
      </ListPageShell>
    );
  }

  return (
    <ListPageShell title="No access">
      <ListEmptyState
        icon="scope"
        title="Your role does not include this page"
        description="An admin of this organization can change your role."
        action={
          <Button asChild>
            <Link to="/">Go to Home</Link>
          </Button>
        }
      />
    </ListPageShell>
  );
}
