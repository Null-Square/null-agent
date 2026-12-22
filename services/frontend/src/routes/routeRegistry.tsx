import type { ReactNode } from 'react';
import { matchPath, Navigate } from 'react-router-dom';
import { lazyPage } from '@shared/lib/lazyPage';

import { SetupWizard } from '@modules/onboarding';
import type { OrgCapability } from '@modules/permissions';
import {
  LegacyExposureDetailRedirect,
  LegacyFindingDetailRedirect,
} from '@shared/lib/legacyRouteRedirects';

const Home = lazyPage(() => import('@/routes/Home'));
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
const SettingsScopes = lazyPage(() => import('@/routes/SettingsScopes'));
const ScopeDetail = lazyPage(() => import('@/routes/ScopeDetail'));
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
  public?: boolean;
  /**
   * Org capability required to reach this route. When set, RouteGuard renders
   * an access-denied screen for users without it. Omit for routes the person
   * can always see (agent home, etc.). What the sidebar shows is decided in
   * `modules/layout/navigation.ts`.
   */
  requiredCapability?: OrgCapability;
};

export const routeRegistry: RouteConfig[] = [
  // Agent-OS Routes
  { id: 'root', path: '/', title: 'Home', element: <Home />, layout: 'sidebar' },
  // Conversations are opened from the assistant panel rather than a duplicate
  // primary-navigation destination.
  { id: 'chat', path: '/chat', title: 'Assistant', element: <Chat />, layout: 'sidebar' },
  { id: 'setup', path: '/setup', title: 'Set up', element: <SetupWizard />, layout: 'blank' },
  { id: 'onboarding', path: '/onboarding', title: 'Set up', element: <OnboardingPage />, layout: 'blank' },
  { id: 'dashboard', path: '/dashboard', title: 'Dashboard', element: <Dashboard />, requiredCapability: 'org.read' },

  // SecurityOps — Primary nav (all four org roles can read findings/assets/runs)
  { id: 'risks', path: '/risks', title: 'Risks', element: <Risks />, requiredCapability: 'org.finding.read' },
  // Old destinations kept as redirects only — bookmarks, the product tour and
  // notification deep links all still point at them. Audit §7A.
  { id: 'risk-detail', path: '/risks/:id', title: 'Risk', element: <FindingDetail />, requiredCapability: 'org.finding.read' },
  { id: 'risk-advisory-detail', path: '/risks/advisory/:id', title: 'Risk', element: <ExposureDetail />, requiredCapability: 'org.finding.read' },
  { id: 'findings-legacy', path: '/findings', element: <Navigate to="/risks" replace />, requiredCapability: 'org.finding.read' },
  { id: 'finding-detail-legacy', path: '/findings/:id', element: <LegacyFindingDetailRedirect />, requiredCapability: 'org.finding.read' },
  { id: 'exposures', path: '/exposures', element: <Navigate to="/risks" replace />, requiredCapability: 'org.finding.read' },
  { id: 'exposure-detail-legacy', path: '/exposures/:id', element: <LegacyExposureDetailRedirect />, requiredCapability: 'org.finding.read' },
  { id: 'assets', path: '/assets', title: 'Assets', element: <Assets />, requiredCapability: 'org.scope.read' },
  { id: 'asset-detail', path: '/assets/:id', title: 'Asset', element: <AssetDetail />, requiredCapability: 'org.scope.read' },
  // Viewer can read runs but not start them; gating starts/cancels happens on the buttons.
  { id: 'runs', path: '/runs', title: 'Assessments', element: <Runs />, requiredCapability: 'org.scope.read' },
  { id: 'risk-code-occurrence', path: '/risks/code/:occurrenceId', title: 'Risk', element: <FindingDetail />, requiredCapability: 'org.finding.read' },
  { id: 'run-detail', path: '/runs/:id', title: 'Assessment', element: <RunDetail />, requiredCapability: 'org.scope.read' },
  { id: 'workbench', path: '/runs/:id/workbench', title: 'Workbench', element: <Workbench />, requiredCapability: 'org.scope.read' },
  { id: 'compliance', path: '/compliance', title: 'Compliance', element: <Compliance />, requiredCapability: 'org.scope.read' },
  { id: 'compliance-control', path: '/compliance/:frameworkKey/:controlId', title: 'Control', element: <ComplianceControl />, requiredCapability: 'org.scope.read' },

  // SecurityOps — Settings + admin surfaces
  // Settings home + organization edit: only admins.
  { id: 'settings-home', path: '/settings', title: 'Settings', element: <Settings />, requiredCapability: 'org.settings.write' },
  { id: 'settings-org', path: '/settings/organization', element: <Navigate to="/settings" replace />, requiredCapability: 'org.settings.write' },
  // Scopes: read-only for analyst/viewer; create/edit gated inside the page.
  { id: 'settings-scopes', path: '/scopes', title: 'Scopes', element: <SettingsScopes />, requiredCapability: 'org.scope.read' },
  { id: 'scope-detail', path: '/scopes/:id', title: 'Scope', element: <ScopeDetail />, requiredCapability: 'org.scope.read' },
  // Credentials + automations: lead/admin only.
  { id: 'settings-automations', path: '/automations', title: 'Automations', element: <SettingsAutomations />, requiredCapability: 'org.automation.manage' },
  { id: 'automation-detail', path: '/automations/:id', title: 'Automation', element: <AutomationDetail />, requiredCapability: 'org.automation.manage' },
  { id: 'settings-credentials', path: '/credentials', title: 'Credentials', element: <SettingsCredentials />, requiredCapability: 'org.credentials.write' },
  { id: 'settings-audit-logs', path: '/audit-logs', title: 'Audit log', element: <SettingsAuditLogs />, requiredCapability: 'org.audit.read' },

  { id: 'not-found', path: '*', title: 'Page not found', element: <NotFound />, public: true },
];

export const getRouteMeta = (pathname: string): RouteConfig | undefined => {
  const matchable = routeRegistry.filter((route) => route.path !== '*');
  const match = matchable.find((route) => matchPath({ path: route.path, end: true }, pathname));
  return match ?? routeRegistry.find((route) => route.path === '*');
};
