import React, { useState } from 'react';
import { Menu } from 'lucide-react';

import { cn } from '../cn';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../Sheet';
import { AppRail, type AppRailProps } from './AppRail';

/**
 * AppShell — the rail, the page beside it, and the phone.
 *
 * The rail is fixed, so the page reserves its width rather than flowing under
 * it: the collapsed width normally, the open width while it is pinned. Below
 * the rail's breakpoint the same destinations arrive as a top bar and a drawer,
 * because a 72px column on a phone is a column of nothing.
 *
 * The drawer is the kit's `Sheet`, so it traps focus, locks the page behind it
 * and closes on Escape without any of that being written again here.
 */

export interface AppShellProps extends Omit<AppRailProps, 'variant'> {
  children: React.ReactNode;
  /** Shown in the mobile bar beside the mark. Usually the scope name. */
  mobileTitle?: React.ReactNode;
  mobileMark?: React.ReactNode;
  /** Controls at the end of the mobile bar, such as notifications. */
  mobileActions?: React.ReactNode;
  /** Full-bleed banners that sit above the page, under the mobile bar. */
  banner?: React.ReactNode;
  mainClassName?: string;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  mobileTitle,
  mobileMark,
  mobileActions,
  banner,
  mainClassName,
  ...rail
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  // A destination closes the drawer it was picked from.
  const drawerGroups = rail.groups.map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      onSelect: () => {
        setDrawerOpen(false);
        item.onSelect?.();
      },
    })),
  }));

  return (
    <div className="min-h-screen bg-background font-sans text-foreground selection:bg-primary selection:text-primary-foreground">
      {/* First stop for a keyboard: every page starts with the same dozen
          destinations, and nobody should have to tab through them each time. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[1100] focus:border focus:border-border-strong focus:bg-background focus:px-4 focus:py-3 focus:text-sm focus:font-semibold"
      >
        Skip to content
      </a>

      <AppRail {...rail} />

      <header className="fixed inset-x-0 top-0 z-[150] flex h-14 items-center justify-between gap-2 border-b border-border bg-background/90 px-3 backdrop-blur-xl md:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          className="flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
        >
          <Menu size={20} strokeWidth={1.6} />
        </button>
        <div className="flex min-w-0 items-center gap-2.5">
          {mobileMark}
          <span className="truncate text-sm font-semibold">{mobileTitle}</span>
        </div>
        <div className="flex h-10 min-w-10 shrink-0 items-center justify-end">{mobileActions}</div>
      </header>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="w-[260px] max-w-[85vw] border-border p-0 md:hidden">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Every page of the app</SheetDescription>
          {/* The utility group stays in the bar (`mobileActions`): a popover
              opened from inside a 260px drawer has nowhere to go. */}
          <AppRail {...rail} groups={drawerGroups} utility={undefined} variant="panel" className="w-full" />
        </SheetContent>
      </Sheet>

      {/* The literals have to stay literal — Tailwind scans source text, so an
          interpolated `md:pl-[${RAIL_COLLAPSED_WIDTH}px]` generates no rule. */}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          'relative flex min-h-screen flex-col overflow-x-hidden pt-14 outline-none transition-[padding] duration-300 motion-reduce:transition-none md:pt-0',
          rail.pinned ? 'md:pl-[240px]' : 'md:pl-[72px]',
          mainClassName,
        )}
      >
        {banner}
        {children}
      </main>
    </div>
  );
};
