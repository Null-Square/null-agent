import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AppShell,
  CellIcon,
  Logo,
  Popover,
  railUtilityClass,
  type AppRailItem,
  type AppRailLinkProps,
} from '@null-ai/design-tokens/ui';

import { useAuth, useProfile } from '@modules/auth';
import { AssistantButton, AssistantPanel } from '@modules/chat';
import { useAttention, useMarkSeen } from '@modules/layout/api/attention';
import { useNotificationStream } from '@modules/notifications/hooks/useNotificationStream';
import { useUnreadCount } from '@modules/notifications/hooks/useNotifications';
import { NotificationPanel } from '@modules/notifications/ui/NotificationPanel';
import { useOrgPermissions } from '@modules/permissions';
import { useScope } from '@shared/contexts/ScopeContext';
import { useLiveDataSync } from '@shared/hooks/useLiveDataSync';

import { APP_CONFIG_ITEMS, APP_NAV_ITEMS, type NavItem } from './navigation';
import { shouldRenderAssistantPanel } from './sidebarLayoutVisibility';
import { ConnectionNotice } from './ui/ConnectionNotice';
import { ScopeSwitcher } from './ui/ScopeSwitcher';

const RAIL_PINNED_KEY = 'null-ai.railPinned';
/** Wide enough that the open rail costs the page nothing it needs. */
const ROOMY_WIDTH = 1280;

/**
 * Open until the person says otherwise, where there is room: eleven marks with
 * no names is a puzzle on the first day, and one click folds it away for good.
 */
const readPinned = (): boolean => {
  const saved = window.localStorage.getItem(RAIL_PINNED_KEY);
  return saved === null ? window.innerWidth >= ROOMY_WIDTH : saved === 'true';
};

const getInitials = (displayName?: string | null, email?: string | null) => {
  const source = (displayName || email || '').trim();
  if (!source) return 'OP';
  const tokens = source.split(/\s+/).filter(Boolean);
  return (tokens.length > 1 ? `${tokens[0][0]}${tokens[1][0]}` : source.slice(0, 2)).toUpperCase();
};

const renderRailLink = ({ href, children, ...props }: AppRailLinkProps) => (
  <Link to={href} {...props}>
    {children}
  </Link>
);

function NotificationBell({ unread, position }: { unread: number; position: 'top-left' | 'bottom-right' }) {
  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications';
  return (
    <Popover
      position={position}
      trigger={
        <button type="button" title="Notifications" aria-label={label} className={railUtilityClass}>
          <CellIcon name="notifications" size={18} signalColor="currentColor" />
          {unread > 0 ? (
            <span aria-hidden className="ns-attention absolute right-1.5 top-1.5 h-1.5 w-1.5 bg-primary" />
          ) : null}
        </button>
      }
      content={({ close }) => <NotificationPanel onClose={close} />}
    />
  );
}

export default function SidebarLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { profile } = useProfile();
  const { activeScopeId, scopes } = useScope();
  const permissions = useOrgPermissions();
  const signedIn = Boolean(user);
  const { data: unreadCount } = useUnreadCount({ enabled: signedIn });
  /* Counts of work waiting per destination. Failure resolves to `{}`, so the
     rail simply shows no marks. */
  const { data: attention } = useAttention(signedIn);
  useNotificationStream({ enabled: signedIn });
  /* Beside the bell because both ride the same socket, and because this is the
     one component every page is inside. */
  useLiveDataSync(signedIn);

  const [pinned, setPinned] = useState(readPinned);
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
  const changePinned = useCallback((next: boolean) => {
    setPinned(next);
    window.localStorage.setItem(RAIL_PINNED_KEY, String(next));
  }, []);

  /* ── ARRIVING AT A DESTINATION IS WHAT CLEARS ITS MARK ──
     The trigger is the ARRIVAL, never the count: a count is what the write
     changes, and a trigger the write can change loops the moment one write
     does not stick (it once sent 1,927 requests in fifteen minutes). Whether
     the server tracks this destination at all is a stable fact, so it is the
     only condition. */
  const { mutate: markSeen } = useMarkSeen();
  const markSeenRef = useRef(markSeen);
  useEffect(() => {
    markSeenRef.current = markSeen;
  }, [markSeen]);
  const activeItemId = useMemo(
    () => [...APP_NAV_ITEMS, ...APP_CONFIG_ITEMS].find((item) => item.matcher(pathname))?.id,
    [pathname],
  );
  const isTracked = Boolean(activeItemId && attention && activeItemId in attention);
  useEffect(() => {
    if (activeItemId && isTracked) markSeenRef.current(activeItemId);
  }, [pathname, activeItemId, isTracked]);

  const toRailItem = (item: NavItem): AppRailItem => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    href: item.path,
    preview: item.preview,
    active: item.matcher(pathname),
    locked: Boolean(item.capability && !permissions.isLoading && !permissions.has(item.capability)),
    count: attention?.[item.id] ?? 0,
  });

  // The button that opened the assistant gets the focus back.
  const [assistantOpener, setAssistantOpener] = useState<HTMLElement | null>(null);
  const hasAssistant = signedIn && shouldRenderAssistantPanel(pathname);

  const unread = signedIn ? (unreadCount ?? 0) : 0;
  const activeScopeName = scopes.find((scope) => scope.id === activeScopeId)?.name;

  return (
    <>
      <AppShell
        aria-label="Primary"
        identity={(expanded) => <ScopeSwitcher expanded={expanded} onOpenChange={setScopeMenuOpen} />}
        groups={[
          { label: 'Operate', items: APP_NAV_ITEMS.map(toRailItem) },
          { label: 'Setup', items: APP_CONFIG_ITEMS.map(toRailItem) },
        ]}
        account={{
          name: profile?.full_name || 'Owner',
          meta: user?.email,
          initials: getInitials(profile?.full_name, user?.email),
        }}
        utility={signedIn ? <NotificationBell unread={unread} position="top-left" /> : undefined}
        renderLink={renderRailLink}
        pinned={pinned}
        onPinnedChange={changePinned}
        holdOpen={scopeMenuOpen}
        mobileMark={<Logo alt="" className="h-6 w-6 shrink-0" />}
        mobileTitle={activeScopeName ?? 'Null AI'}
        mobileActions={
          signedIn ? (
            <>
              {hasAssistant ? <AssistantButton placement="bar" onOpen={setAssistantOpener} /> : null}
              <NotificationBell unread={unread} position="bottom-right" />
            </>
          ) : undefined
        }
      >
        <ConnectionNotice />
        {children}
      </AppShell>
      {hasAssistant ? (
        <>
          <AssistantButton placement="edge" onOpen={setAssistantOpener} />
          <AssistantPanel opener={assistantOpener} onClose={() => setAssistantOpener(null)} />
        </>
      ) : null}
    </>
  );
}
