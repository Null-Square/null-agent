import type { CellIconName } from '@null-ai/design-tokens/ui';
import type { OrgCapability } from '@modules/permissions';

export type NavItem = {
  id: string;
  label: string;
  path: string;
  icon: CellIconName;
  /** Marks an experimental page with a small "Preview" badge. */
  preview?: boolean;
  matcher: (pathname: string) => boolean;
  /** Org capability this page needs. Without one, the item is always open. */
  capability?: OrgCapability;
};

const under = (path: string) => (pathname: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/** The work: what was found, where, and by which assessment. */
export const APP_NAV_ITEMS: NavItem[] = [
  { id: 'agent', label: 'Home', path: '/', icon: 'workbench', matcher: (pathname) => pathname === '/' },
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: 'dashboard', matcher: under('/dashboard'), capability: 'org.read' },
  { id: 'assets', label: 'Assets', path: '/assets', icon: 'assets', matcher: under('/assets'), capability: 'org.scope.read' },
  {
    // Findings and exposures are one destination; origin is a facet inside it.
    // The old paths still redirect here, so they light the same mark.
    id: 'risks',
    label: 'Risks',
    path: '/risks',
    icon: 'findings',
    matcher: (pathname) => ['/risks', '/findings', '/exposures'].some((path) => under(path)(pathname)),
    capability: 'org.finding.read',
  },
  { id: 'runs', label: 'Assessments', path: '/runs', icon: 'runs', matcher: under('/runs'), capability: 'org.scope.read' },
  { id: 'compliance', label: 'Compliance', path: '/compliance', icon: 'compliance', matcher: under('/compliance'), capability: 'org.scope.read' },
];

/** What the work needs: targets, sign-ins, schedules, machines, settings. */
export const APP_CONFIG_ITEMS: NavItem[] = [
  { id: 'scopes', label: 'Scopes', path: '/scopes', icon: 'scope', matcher: under('/scopes'), capability: 'org.scope.read' },
  { id: 'credentials', label: 'Credentials', path: '/credentials', icon: 'credentials', matcher: under('/credentials'), capability: 'org.credentials.write' },
  { id: 'automations', label: 'Automations', path: '/automations', icon: 'automations', matcher: under('/automations'), capability: 'org.automation.manage' },
  { id: 'runners', label: 'Runners', path: '/runners', icon: 'runner', matcher: under('/runners'), capability: 'org.runner.manage' },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: 'settings',
    matcher: (pathname) => under('/settings')(pathname) || under('/audit-logs')(pathname),
    capability: 'org.member.manage',
  },
];
