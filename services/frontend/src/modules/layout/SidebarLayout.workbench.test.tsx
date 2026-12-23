/* @vitest-environment jsdom */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SidebarLayout from './SidebarLayout';

const themeMocks = vi.hoisted(() => ({ toggleTheme: vi.fn() }));

vi.mock('@modules/auth', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'owner@example.com' } }),
  useProfile: () => ({ profile: { full_name: 'Owner' } }),
}));

vi.mock('@modules/permissions', () => ({
  useOrgPermissions: () => ({ has: () => true }),
}));

vi.mock('@shared/contexts/ScopeContext', () => ({
  useScope: () => ({
    activeScopeId: 'scope-1',
    setActiveScopeId: vi.fn(),
    scopes: [{ id: 'scope-1', name: 'example.com Website', targetCount: 1 }],
  }),
}));

/* The rail asks what work is waiting behind each destination. Mocked here for
   the same reason the unread count is: both are react-query hooks, and this
   file is about the shell, not about wiring a QueryClient. */
vi.mock('@modules/layout/api/attention', () => ({
  useAttention: () => ({ data: {} }),
  useMarkSeen: () => ({ mutate: vi.fn() }),
}));

vi.mock('@modules/notifications/hooks/useNotifications', () => ({
  useUnreadCount: () => ({ data: 3 }),
}));

vi.mock('@modules/notifications/hooks/useNotificationStream', () => ({
  useNotificationStream: () => ({ connected: false }),
}));

/* Mocked for the same reason the notification stream is: this suite renders
   the layout without a QueryClientProvider, and the live-refresh hook needs a
   client. Its own behaviour is covered in useLiveDataSync.test.tsx. */
vi.mock('@shared/hooks/useLiveDataSync', () => ({
  useLiveDataSync: () => undefined,
}));
/* Needs a client too, and has its own test: ConnectionNotice.test.tsx. */
vi.mock('./ui/ConnectionNotice', () => ({ ConnectionNotice: () => null }));

vi.mock('@modules/notifications/ui/NotificationPanel', () => ({
  NotificationPanel: () => <div>Notification panel</div>,
}));

vi.mock('@modules/chat', () => ({
  AssistantButton: ({ placement, onOpen }: { placement: string; onOpen: (button: HTMLButtonElement) => void }) => (
    <button type="button" onClick={(event) => onOpen(event.currentTarget)}>Assistant {placement}</button>
  ),
  AssistantPanel: ({ opener, onClose }: { opener: HTMLElement | null; onClose: () => void }) =>
    opener ? <button type="button" onClick={onClose}>Opened by {opener.textContent}</button> : null,
}));

// Spread the real kit rather than listing what this file happens to use: a
// hand-written stub breaks the day the component imports one more thing from
// it, which is a test failure that says nothing about the component. The theme
// is the one part this file watches.
vi.mock('@null-ai/design-tokens/ui', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('@null-ai/design-tokens/ui')),
}));

vi.mock('../../../../../packages/design-tokens/src/theme/ThemeProvider', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: themeMocks.toggleTheme }),
}));

const renderShell = (width: number, address = '/dashboard') => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  return render(
    <MemoryRouter initialEntries={[address]}>
      <SidebarLayout>
        <div>Dashboard content</div>
      </SidebarLayout>
    </MemoryRouter>,
  );
};

const railOf = (container: HTMLElement) => container.querySelector('aside')!;
const railIsOpen = (container: HTMLElement) => within(railOf(container)).queryByText('Scope') !== null;

beforeEach(() => {
  window.localStorage.clear();
  themeMocks.toggleTheme.mockReset();
});

describe('the app shell', () => {
  it('names every destination and who is signed in', () => {
    const { container } = renderShell(1440);
    const rail = within(railOf(container));

    expect(rail.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(rail.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(rail.getByRole('link', { name: 'Risks' })).toHaveAttribute('href', '/risks');
    expect(rail.getByRole('link', { name: 'Assessments' })).toHaveAttribute('href', '/runs');
    expect(rail.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    expect(rail.queryByTitle(/credits/i)).toBeNull();
    expect(rail.getByLabelText('Account')).toHaveTextContent('owner@example.com');
    expect(screen.getByText('Dashboard content')).toBeInTheDocument();
  });

  it('switches the theme from the rail', () => {
    const { container } = renderShell(1440);
    fireEvent.click(within(railOf(container)).getByRole('button', { name: 'Switch to light mode' }));
    expect(themeMocks.toggleTheme).toHaveBeenCalledOnce();
  });

  it('opens with its names showing where there is room, and folds away for good', () => {
    const first = renderShell(1440);
    expect(railIsOpen(first.container)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Collapse the menu' }));
    expect(railIsOpen(first.container)).toBe(false);
    first.unmount();

    const second = renderShell(1440);
    expect(railIsOpen(second.container)).toBe(false);
  });

  it('starts collapsed on a small screen and opens under the pointer', () => {
    const { container } = renderShell(1100);
    expect(railIsOpen(container)).toBe(false);

    fireEvent.mouseEnter(railOf(container));
    expect(railIsOpen(container)).toBe(true);
    fireEvent.mouseLeave(railOf(container));
    expect(railIsOpen(container)).toBe(false);
  });

  it('opens for a keyboard too, and closes when focus leaves it', () => {
    const { container } = renderShell(1100);
    const link = within(railOf(container)).getByRole('link', { name: 'Risks' });
    // jsdom has no notion of keyboard focus, so the one selector it is asked
    // about is answered here.
    link.matches = (selector: string) => selector === ':focus-visible';

    act(() => link.focus());
    expect(railIsOpen(container)).toBe(true);
    act(() => link.blur());
    expect(railIsOpen(container)).toBe(false);
  });

  it('is a menu button and a drawer on a phone, not a locked door', () => {
    renderShell(390);
    expect(screen.queryByText(/desktop only/i)).toBeNull();
    expect(screen.getByText('Dashboard content')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    fireEvent.click(within(drawer).getByRole('link', { name: 'Risks' }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
  });

  it('opens notifications from a real button that says how many are unread', () => {
    const { container } = renderShell(1440);
    fireEvent.click(within(railOf(container)).getByRole('button', { name: 'Notifications, 3 unread' }));
    expect(screen.getByText('Notification panel')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Notification panel')).toBeNull();
  });

  it('has the assistant at the edge of the window, and in the top bar of a phone', () => {
    const { unmount } = renderShell(390);
    for (const placement of ['edge', 'bar']) {
      fireEvent.click(screen.getByRole('button', { name: `Assistant ${placement}` }));
      fireEvent.click(screen.getByRole('button', { name: `Opened by Assistant ${placement}` }));
      expect(screen.queryByRole('button', { name: /^Opened by/ })).toBeNull();
    }
    unmount();

    renderShell(1440, '/chat');
    expect(screen.queryByRole('button', { name: /^Assistant/ })).toBeNull();
  });

  it('lets a keyboard skip straight to the page', () => {
    renderShell(1440);
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });
});
