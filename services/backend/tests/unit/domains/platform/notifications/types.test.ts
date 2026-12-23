import { vi, describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
/**
 * Notification Types Unit Tests
 */

import { NotificationType } from '@/domains/platform/notifications/types';

describe('NotificationType enum', () => {
  it('has all expected types', () => {
    expect(NotificationType.TASK_COMPLETED).toBe('task_completed');
    expect(NotificationType.ACTION_REQUIRED).toBe('action_required');
    expect(NotificationType.SESSION_ERROR).toBe('session_error');
    expect(NotificationType.SYSTEM).toBe('system');
    expect(NotificationType.WARNING).toBe('warning');
    expect(NotificationType.ALERT).toBe('alert');
  });
});
