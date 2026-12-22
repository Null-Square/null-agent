import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { LayoutDashboard, AlertTriangle, Globe, Play, ShieldCheck } from 'lucide-react';
import type React from 'react';
import { matchPath, Navigate } from 'react-router-dom';
import { lazyPage } from '@shared/lib/lazyPage';
import type { NavGroup, NavItem } from '@shared/types/navigation';

import { HomePage } from '@modules/dashboard';
import { SetupWizard } from '@modules/onboarding';
import type { OrgCapability } from '@modules/permissions';
import { Terminal } from 'lucide-react';
import {
  LegacyExposureDetailRedirect,
  LegacyFindingDetailRedirect,
} from '@shared/lib/legacyRouteRedirects';

const OnboardingPage = lazyPage(() => import('@/routes/Onboarding'));
const Dashboard = lazyPage(() => import('@/routes/Dashboard'));
const Compliance = lazyPage(() => import('@/routes/Compliance'));
const ComplianceControl = lazyPage(() => import('@/routes/ComplianceControl'));
const Chat = lazyPage(() => import('@/routes/Chat'));

const NotFound = lazyPage(() => import('@/routes/NotFound'));

// SecurityOps routes
const Risks = lazyPage(() => import('@/routes/Risks'));
const ExposureDetail = lazyPage(() => import('@/routes/ExposureDetail'));
const FindingDetail = lazyPage(() => import('@/routes/FindingDetail'));
const Assets = lazyPage(() => import('@/routes/Assets'));
const AssetDetail = lazyPage(() => import('@/routes/AssetDetail'));
const Runs = lazyPage(() => import('@/routes/Runs'));

const RunDetail = lazyPage(() => import('@/routes/RunDetail'));
const Workbench = lazyPage(() => import('@/routes/Workbench'));
const Settings = lazyPage(() => import('@/routes/Settings'));
const SettingsOrg = lazyPage(() => import('@/routes/SettingsOrg'));
const SettingsScopes = lazyPage(() => import('@/routes/SettingsScopes'));
const ScopeDetail = lazyPage(() => import('@/routes/ScopeDetail'));
const SettingsRunners = lazyPage(() => import('@/routes/SettingsRunners'));
const RunnerDetail = lazyPage(() => import('@/routes/RunnerDetail'));
const SettingsAutomations = lazyPage(() => import('@/routes/SettingsAutomations'));
const AutomationDetail = lazyPage(() => import('@/routes/AutomationDetail'));
const SettingsCredentials = lazyPage(() => import('@/routes/SettingsCredentials'));
const SettingsAuditLogs = lazyPage(() => import('@/modules/settings/ui/SettingsAuditLogs'));

export type RouteConfig = {
  id: string;
  path: string;
  /** Names the browser tab. A record page puts the record's own name there once it has it. */
  title?: string;
  element: ReactNode;
  layout?: 'sidebar' | 'blank';
  nav?: boolean;
  label?: string;
  /** A lucide icon or a brand `CellIcon` glyph — see `navGlyph`. */
  icon?: LucideIcon | React.ComponentType<{ className?: string; strokeWidth?: number }>;
  group?: string;
  order?: number;
  public?: boolean;
  /**
   * Org capability required to reach this route. When set, RouteGuard renders
   * an access-denied screen for users without the cap; the sidebar also hides
   * the nav entry. Omit for routes the person can always see (agent home, etc.).
   */
  requiredCapability?: OrgCapability;
};

export const routeRegistry: RouteConfig[] = [
  // Agent-OS Routes
  { id: 'root', path: '/', title: 'Home', element: <HomePage />, nav: true, label: 'Home', icon: Terminal, group: 'Agent', order: 0, layout: 'sidebar' },
  // Conversations are opened from the assistant panel rather than a duplicate
  // primary-navigation destination.
  { id: 'chat', path: '/chat', title: 'Assistant', element: <Chat />, layout: 'sidebar' },
  { id: 'setup', path: '/setup', title: 'Set up', element: <SetupWizard />, layout: 'blank' },
  { id: 'onboarding', path: '/onboarding', title: 'Set up', element: <OnboardingPage />, layout: 'blank' },
  { id: 'dashboard', path: '/dashboard', title: 'Dashboard', element: <Dashboard />, nav: true, label: 'Dashboard', icon: LayoutDashboard, group: 'Operations', order: 2, requiredCapability: 'org.read' },

  // SecurityOps — Primary nav (all four org roles can read findings/assets/runs)
  { id: 'risks', path: '/risks', title: 'Risks', element: <Risks />, nav: true, label: 'Risks', icon: AlertTriangle, group: 'Operations', order: 3, requiredCapability: 'org.finding.read' },
  // Old destinations kept as redirects only — bookmarks, the product tour and
  // notification deep links all still point at them. Audit §7A.
  { id: 'risk-detail', path: '/risks/:id', title: 'Risk', element: <FindingDetail />, requiredCapability: 'org.finding.read' },
  { id: 'risk-advisory-detail', path: '/risks/advisory/:id', title: 'Risk', element: <ExposureDetail />, requiredCapability: 'org.finding.read' },
  { id: 'findings-legacy', path: '/findings', element: <Navigate to="/risks" replace />, requiredCapability: 'org.finding.read' },
  { id: 'finding-detail-legacy', path: '/findings/:id', element: <LegacyFindingDetailRedirect />, requiredCapability: 'org.finding.read' },
  { id: 'exposures', path: '/exposures', element: <Navigate to="/risks" replace />, requiredCapability: 'org.finding.read' },
  { id: 'exposure-detail-legacy', path: '/exposures/:id', element: <LegacyExposureDetailRedirect />, requiredCapability: 'org.finding.read' },
  { id: 'assets', path: '/assets', title: 'Assets', element: <Assets />, nav: true, label: 'Assets', icon: Globe, group: 'Operations', order: 5, requiredCapability: 'org.scope.read' },
  { id: 'asset-detail', path: '/assets/:id', title: 'Asset', element: <AssetDetail />, requiredCapability: 'org.scope.read' },
  // Viewer can read runs but not start them; gating starts/cancels happens on the buttons.
  { id: 'runs', path: '/runs', title: 'Assessments', element: <Runs />, nav: true, label: 'Assessments', icon: Play, group: 'Operations', order: 6, requiredCapability: 'org.scope.read' },
  { id: 'risk-code-occurrence', path: '/risks/code/:occurrenceId', title: 'Risk', element: <FindingDetail />, requiredCapability: 'org.finding.read' },
  { id: 'run-detail', path: '/runs/:id', title: 'Assessment', element: <RunDetail />, requiredCapability: 'org.scope.read' },
  { id: 'workbench', path: '/runs/:id/workbench', title: 'Workbench', element: <Workbench />, requiredCapability: 'org.scope.read' },
  { id: 'compliance', path: '/compliance', title: 'Compliance', element: <Compliance />, nav: true, label: 'Compliance', icon: ShieldCheck, group: 'Operations', order: 7, requiredCapability: 'org.scope.read' },
  { id: 'compliance-control', path: '/compliance/:frameworkKey/:controlId', title: 'Control', element: <ComplianceControl />, requiredCapability: 'org.scope.read' },

  // SecurityOps — Settings + admin surfaces
  // Settings home + organization edit: only admins.
  { id: 'settings-home', path: '/settings', title: 'Settings', element: <Settings />, requiredCapability: 'org.settings.write' },
  { id: 'settings-org', path: '/settings/organization', title: 'Organization', element: <SettingsOrg />, requiredCapability: 'org.member.manage' },
  // Scopes: read-only for analyst/viewer; create/edit gated inside the page.
  { id: 'settings-scopes', path: '/scopes', title: 'Scopes', element: <SettingsScopes />, requiredCapability: 'org.scope.read' },
  { id: 'scope-detail', path: '/scopes/:id', title: 'Scope', element: <ScopeDetail />, requiredCapability: 'org.scope.read' },
  // Runners + credentials + automations: lead/admin only.
  { id: 'settings-runners', path: '/runners', title: 'Runners', element: <SettingsRunners />, requiredCapability: 'org.runner.manage' },
  { id: 'runner-detail', path: '/runners/:id', title: 'Runner', element: <RunnerDetail />, requiredCapability: 'org.runner.manage' },
  { id: 'settings-automations', path: '/automations', title: 'Automations', element: <SettingsAutomations />, requiredCapability: 'org.automation.manage' },
  { id: 'automation-detail', path: '/automations/:id', title: 'Automation', element: <AutomationDetail />, requiredCapability: 'org.automation.manage' },
  { id: 'settings-credentials', path: '/credentials', title: 'Credentials', element: <SettingsCredentials />, requiredCapability: 'org.credentials.write' },
  { id: 'settings-audit-logs', path: '/audit-logs', title: 'Audit log', element: <SettingsAuditLogs />, requiredCapability: 'org.audit.read' },

  { id: 'not-found', path: '*', title: 'Page not found', element: <NotFound />, public: true },
];

type NavItemWithOrder = NavItem & { order: number; group: string; requiredCapability?: string };

const toNavItems = (routes: RouteConfig[]): NavItemWithOrder[] =>
  routes
    .filter((route): route is RouteConfig & Required<Pick<RouteConfig, 'label' | 'group'>> => Boolean(route.nav && route.label && route.group))
    .map((route) => ({
      id: route.id,
      label: route.label!,
      path: route.path,
      icon: route.icon!,
      group: route.group!,
      order: route.order ?? 0,
      requiredCapability: route.requiredCapability,
    }));

export const navGroups: NavGroup[] = (() => {
  const grouped = new Map<string, NavItemWithOrder[]>();
  toNavItems(routeRegistry).forEach((item) => {
    const existing = grouped.get(item.group) ?? [];
    existing.push(item);
    grouped.set(item.group, existing);
  });

  return Array.from(grouped.entries()).map(([label, items]) => ({
    label,
    items: items
      .sort((a, b) => a.order - b.order)
      .map(({ group: _group, order: _order, ...navItem }) => navItem),
  }));
})();

/**
 * Filter nav groups down to entries the user can access. Items without a
 * `requiredCapability` are always shown; gated items appear only when the
 * predicate returns true. Groups that empty out are dropped.
 */
export const filterNavGroupsByCapability = (
  groups: NavGroup[],
  hasCapability: (cap: string) => boolean,
): NavGroup[] =>
  groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const cap = (item as NavItem & { requiredCapability?: string }).requiredCapability;
        return !cap || hasCapability(cap);
      }),
    }))
    .filter((group) => group.items.length > 0);

export const getRouteMeta = (pathname: string): RouteConfig | undefined => {
  const matchable = routeRegistry.filter((route) => route.path !== '*');
  const match = matchable.find((route) => matchPath({ path: route.path, end: true }, pathname));
  return match ?? routeRegistry.find((route) => route.path === '*');
};


