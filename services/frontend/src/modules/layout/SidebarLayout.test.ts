import { describe, expect, it } from 'vitest';
import { APP_CONFIG_ITEMS, APP_NAV_ITEMS } from './navigation';
import { shouldRenderAssistantPanel } from './sidebarLayoutVisibility';

describe('APP_NAV_ITEMS', () => {
  it('keeps chat out of the primary sidebar', () => {
    // The assistant panel is the way into a conversation — it holds recent
    // conversations, setup actions and the composer. A nav item beside it was a
    // second door to the same room.
    expect(APP_NAV_ITEMS.some((item) => item.id === 'chat')).toBe(false);
  });

  it('includes the compliance page in the primary sidebar', () => {
    const complianceItem = APP_NAV_ITEMS.find((item) => item.id === 'compliance');

    expect(complianceItem?.label).toBe('Compliance');
    expect(complianceItem?.path).toBe('/compliance');
    expect(complianceItem?.matcher('/compliance/soc2')).toBe(true);
  });

  it('does not duplicate Code Review as a standalone sidebar destination', () => {
    expect(APP_NAV_ITEMS.some((item) => item.id === 'code-review')).toBe(false);
  });

  it('lights exactly one destination on every page', () => {
    const lit = (pathname: string) =>
      [...APP_NAV_ITEMS, ...APP_CONFIG_ITEMS].filter((item) => item.matcher(pathname)).map((item) => item.id);

    expect(lit('/')).toEqual(['agent']);
    expect(lit('/risks/advisory/1')).toEqual(['risks']);
    expect(lit('/exposures/1')).toEqual(['risks']);
    expect(lit('/runs/1/workbench')).toEqual(['runs']);
    expect(lit('/scopes/1')).toEqual(['scopes']);
    // The audit log is reached from Settings and goes back there.
    expect(lit('/audit-logs')).toEqual(['settings']);
    // A prefix is not a parent.
    expect(lit('/runs-archive')).toEqual([]);
  });
});

describe('shouldRenderAssistantPanel', () => {
  it('hides the assistant where it is the page itself, and in the workbench', () => {
    expect(shouldRenderAssistantPanel('/chat')).toBe(false);
    expect(shouldRenderAssistantPanel('/chat/123')).toBe(false);
    expect(shouldRenderAssistantPanel('/runs/run-1/workbench')).toBe(false);
  });

  it('shows the assistant launcher on every other page', () => {
    expect(shouldRenderAssistantPanel('/dashboard')).toBe(true);
    expect(shouldRenderAssistantPanel('/')).toBe(true);
    expect(shouldRenderAssistantPanel('/runs/run-1')).toBe(true);
  });
});
