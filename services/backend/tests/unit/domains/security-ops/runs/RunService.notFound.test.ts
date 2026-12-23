import { describe, expect, it, vi } from 'vitest';

import { RunService } from '@/domains/security-ops/runs/RunService';
import { ERROR_CODES } from '@/shared/errors';

describe('an assessment that does not exist', () => {
  const nothing = { select: () => ({ from: () => ({ where: () => ({ limit: vi.fn().mockResolvedValue([]) }) }) }) };
  const service = new RunService(nothing as never, {} as never, {} as never);

  it.each([
    ['opening it', () => service.getById('org-1', 'run-gone')],
    ['cancelling it', () => service.cancel('org-1', 'run-gone')],
    ['pausing it', () => service.transitionStatus('org-1', 'run-gone', 'user_paused')],
  ])('is reported as not found when %s, not as a fault of the server', async (_what, act) => {
    await expect(act()).rejects.toMatchObject({ code: ERROR_CODES.RESOURCE_NOT_FOUND, httpStatus: 404 });
  });
});
