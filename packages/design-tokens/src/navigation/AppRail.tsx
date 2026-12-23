import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

import { cn } from '../cn';
import { CellIcon, type CellIconName } from '../CellIcon';
import { NotificationDot } from '../feedback/NotificationDot';
import { useTheme } from '../theme/ThemeProvider';

/**
 * AppRail — the frame around every page.
 *
 * Product kit, "The shell": a rail carrying the same three things in the same
 * order — the identity block, the destinations, and a utility group that ends
 * with the account. Nothing else earns a permanent place on screen.
 *
 * Collapsed, it is a column of marks; open, the marks have names. It opens on
 * hover, on keyboard focus (a rail that only answers a mouse has no names for
 * anybody tabbing through it), or for good when it is pinned.
 *
 * Destinations are named by `CellIcon`, never by stroke glyphs: a nav item
 * names a place, which is exactly what the icon set is for, and the lit cell in
 * the current page's mark carries the active state.
 *
 * It is router-agnostic: `renderLink` draws a destination, so an app hands over
 * its router's link and a click does not reload the page.
 */

export const RAIL_COLLAPSED_WIDTH = 72;
export const RAIL_EXPANDED_WIDTH = 240;

export interface AppRailItem {
  id: string;
  label: string;
  icon: CellIconName;
  active?: boolean;
  /** Visible and glyphed, but not reachable — a locked route says it is locked. */
  locked?: boolean;
  disabled?: boolean;
  preview?: boolean;
  /** Things waiting for the person behind this destination. 0 shows nothing. */
  count?: number;
  href?: string;
  onSelect?: () => void;
}

export interface AppRailGroup {
  /** Section kicker, shown only while expanded — "Operate", "Setup". */
  label?: string;
  items: AppRailItem[];
}

export interface AppRailIdentity {
  /** The tenant, scope, or workspace this rail is showing. */
  name: React.ReactNode;
  meta?: React.ReactNode;
  /** The mark beside it. A `Logo`, usually. */
  mark?: React.ReactNode;
  onSelect?: () => void;
}

export interface AppRailAccount {
  name: React.ReactNode;
  meta?: React.ReactNode;
  /** Two letters at most. Derived by the caller — it owns the name. */
  initials?: string;
  onSelect?: () => void;
}

/** Everything a destination link needs; spread it on the router's own link. */
export interface AppRailLinkProps {
  href: string;
  title: string;
  'aria-label': string;
  'aria-current': 'page' | undefined;
  'data-nav': string;
  'data-locked': 'true' | 'false';
  className: string;
  onClick?: () => void;
  children: React.ReactNode;
}

export interface AppRailProps {
  /** The block at the top, or a function when it draws itself (a scope switcher). */
  identity?: AppRailIdentity | ((expanded: boolean) => React.ReactNode);
  groups: AppRailGroup[];
  account?: AppRailAccount;
  /**
   * The utility group, before the mode toggle. Icon buttons only —
   * `railUtilityClass` gives them the rail's own treatment.
   */
  utility?: React.ReactNode;
  /** Draws a destination. Defaults to a plain anchor. */
  renderLink?: (props: AppRailLinkProps) => React.ReactNode;
  /** Kept open. Pass `onPinnedChange` as well to show the control for it. */
  pinned?: boolean;
  onPinnedChange?: (pinned: boolean) => void;
  /** Holds the rail open while something inside it is in use, such as a menu. */
  holdOpen?: boolean;
  /** Renders as a static panel instead of a fixed, expanding rail. */
  variant?: 'fixed' | 'panel';
  className?: string;
  'aria-label'?: string;
}

/** The rail's own icon-button treatment, for anything passed to `utility`. */
export const railUtilityClass =
  'relative flex h-9 w-9 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

const renderAnchor = ({ children, ...props }: AppRailLinkProps) => <a {...props}>{children}</a>;

const RailItem: React.FC<{
  item: AppRailItem;
  expanded: boolean;
  renderLink: (props: AppRailLinkProps) => React.ReactNode;
}> = ({ item, expanded, renderLink }) => {
  /* A locked destination never shows a count: a number on a door that will not
     open is a disclosure, and a taunt. */
  const waiting = item.locked ? 0 : (item.count ?? 0);
  const classes = cn(
    'relative flex h-12 shrink-0 items-center text-sm font-medium transition-colors duration-200',
    expanded ? 'w-full px-6' : 'w-full justify-center px-0',
    item.active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
    item.disabled && 'cursor-not-allowed hover:text-muted-foreground',
  );

  const content = (
    <>
      {item.active ? <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-primary" /> : null}
      <span className="relative shrink-0">
        <CellIcon name={item.icon} size={19} signalColor={item.active ? undefined : 'currentColor'} />
        {/* Collapsed there is no room for the number, so the mark carries it. */}
        {waiting > 0 && !expanded ? (
          <NotificationDot size="sm" alert className="absolute -right-1 -top-1 border border-background" />
        ) : null}
      </span>
      <div
        className={cn(
          'overflow-hidden whitespace-nowrap transition-all duration-200 ease-in-out',
          expanded ? 'ml-4 w-auto max-w-[160px] opacity-100' : 'ml-0 w-0 max-w-0 opacity-0',
        )}
      >
        <div className="flex items-center gap-2">
          <span>{item.label}</span>
          {item.preview ? (
            <span className="border border-border px-1.5 py-px text-[10px] text-muted-foreground">Preview</span>
          ) : null}
          {/* Locked stays legible and says why with the glyph; dimming it to
              near-invisible reads as broken. */}
          {item.locked ? <CellIcon name="credentials" size={13} className="text-muted-foreground" /> : null}
          {waiting > 0 ? <NotificationDot count={waiting} alert /> : null}
        </div>
      </div>
    </>
  );

  const shared = {
    title: item.label,
    'aria-label': waiting > 0 ? `${item.label}, ${waiting} new` : item.label,
    'data-nav': item.id,
    'data-locked': item.locked ? ('true' as const) : ('false' as const),
    'aria-current': item.active ? ('page' as const) : undefined,
    className: classes,
  };

  if (item.href && !item.disabled) {
    return <>{renderLink({ ...shared, href: item.href, onClick: item.onSelect, children: content })}</>;
  }

  return (
    <button type="button" disabled={item.disabled} onClick={item.onSelect} {...shared}>
      {content}
    </button>
  );
};

export const AppRail: React.FC<AppRailProps> = ({
  identity,
  groups,
  account,
  utility,
  renderLink = renderAnchor,
  pinned = false,
  onPinnedChange,
  holdOpen = false,
  variant = 'fixed',
  className,
  'aria-label': ariaLabel = 'Primary',
}) => {
  const { theme, toggleTheme } = useTheme();
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // A panel lives inside a drawer, which has no hover state and no reason to collapse.
  const expanded = variant === 'panel' || pinned || holdOpen || hovered || focused;
  const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  const pinLabel = pinned ? 'Collapse the menu' : 'Keep the menu open';

  const body = (
    <>
      {typeof identity === 'function' ? (
        <div className="border-b border-border">{identity(expanded)}</div>
      ) : identity ? (
        <div className="border-b border-border">
          <button
            type="button"
            onClick={identity.onSelect}
            disabled={!identity.onSelect}
            className={cn(
              'flex h-[72px] w-full items-center gap-3 overflow-hidden transition-colors',
              identity.onSelect ? 'hover:bg-muted/10' : 'cursor-default',
              expanded ? 'px-6' : 'justify-center px-0',
            )}
          >
            {identity.mark}
            {expanded ? (
              <span className="flex min-w-0 flex-col items-start truncate text-left">
                <span className="max-w-[140px] truncate text-sm font-semibold text-foreground">{identity.name}</span>
                {identity.meta ? (
                  <span className="mt-0.5 w-fit truncate text-xs text-muted-foreground">{identity.meta}</span>
                ) : null}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}

      <nav aria-label={ariaLabel} className="custom-scrollbar flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden pt-4">
        {groups.map((group, groupIndex) => (
          <React.Fragment key={group.label ?? `group-${groupIndex}`}>
            {/* The seam between one group and the next. Expanded, the group
                names itself in the brand's section-kicker idiom; collapsed,
                there is no room to read a label, so it stays a hairline. */}
            {groupIndex > 0 ? (
              <div className={cn('mb-2 mt-6 transition-all duration-200', expanded ? 'mx-6' : 'mx-4')}>
                <div className="border-t border-border" />
              </div>
            ) : null}
            {group.label ? (
              <div
                className={cn(
                  'shrink-0 overflow-hidden whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground transition-all duration-200',
                  expanded ? 'mx-6 mb-2 max-h-4 opacity-100' : 'mx-4 mb-0 max-h-0 opacity-0',
                )}
              >
                {group.label}
              </div>
            ) : null}
            {group.items.map((item) => (
              <RailItem key={item.id} item={item} expanded={expanded} renderLink={renderLink} />
            ))}
          </React.Fragment>
        ))}
      </nav>

      <div className="mt-auto border-t border-border">
        {/* Whatever the app adds, the mode toggle, then the rail's own control. */}
        <div
          className={cn(
            'flex border-b border-border',
            expanded ? 'h-11 flex-row items-center px-2' : 'flex-col items-center py-1',
          )}
        >
          {utility}
          <button
            type="button"
            onClick={toggleTheme}
            title={themeLabel}
            aria-label={themeLabel}
            className={railUtilityClass}
          >
            {/* icons.html: sun and moon are the one control that carries a
                CellIcon — they name the two modes rather than an action. Never
                below 18px, which is why they are not sized to the rail glyphs. */}
            <CellIcon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
          {onPinnedChange && variant === 'fixed' ? (
            <button
              type="button"
              onClick={() => {
                onPinnedChange(!pinned);
                // Collapsing means now, not once the pointer has left.
                if (pinned) {
                  setHovered(false);
                  setFocused(false);
                }
              }}
              title={pinLabel}
              aria-label={pinLabel}
              aria-pressed={pinned}
              className={cn(railUtilityClass, expanded && 'ml-auto')}
            >
              {pinned ? (
                <PanelLeftClose size={16} strokeWidth={1.6} aria-hidden />
              ) : (
                <PanelLeftOpen size={16} strokeWidth={1.6} aria-hidden />
              )}
            </button>
          ) : null}
        </div>

        {account ? (
          <button
            type="button"
            onClick={account.onSelect}
            disabled={!account.onSelect}
            title="Account"
            aria-label="Account"
            className={cn(
              'group flex h-[64px] w-full items-center bg-background text-foreground transition-colors duration-300',
              account.onSelect ? 'hover:bg-muted/60' : 'cursor-default',
              expanded ? 'px-5' : 'justify-center px-0',
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-border text-xs font-semibold text-muted-foreground transition-colors group-hover:text-foreground">
              {account.initials}
            </span>
            <span
              className={cn(
                'flex flex-col justify-center overflow-hidden whitespace-nowrap text-left transition-all duration-300 ease-in-out',
                expanded ? 'ml-3 w-auto max-w-[160px] opacity-100' : 'ml-0 w-0 max-w-0 opacity-0',
              )}
            >
              <span className="mb-1 truncate text-xs font-semibold leading-none">{account.name}</span>
              {account.meta ? (
                <span className="truncate text-[11px] leading-tight text-muted-foreground">{account.meta}</span>
              ) : null}
            </span>
          </button>
        ) : null}
      </div>
    </>
  );

  if (variant === 'panel') {
    return (
      <div className={cn('flex h-full w-[260px] flex-col bg-background', className)}>
        {body}
      </div>
    );
  }

  return (
    <motion.aside
      initial={false}
      animate={{ width: expanded ? RAIL_EXPANDED_WIDTH : RAIL_COLLAPSED_WIDTH }}
      transition={{ type: 'tween', ease: 'easeInOut', duration: reducedMotion ? 0 : 0.3 }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={(event) => {
        // Keyboard focus only: a click already has the pointer over the rail.
        if (event.target.matches(':focus-visible')) setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      className={cn(
        'fixed inset-y-0 left-0 z-[160] hidden border-r border-border bg-background md:flex md:flex-col',
        className,
      )}
    >
      {body}
    </motion.aside>
  );
};
