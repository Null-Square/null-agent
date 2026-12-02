import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createRisksRouter } from '@/interfaces/http/controllers/risks.router';

const scopeId = '77215a67-bfdd-4df1-ab69-42a838c2ce91';
const riskId = '13ea75c5-0a06-4bec-82e4-52ef6dc7684c';
const occurrenceId = 'f20b8834-1034-4e3f-a418-6f89efc0bcc4';

describe('risks router', () => {
  const read = vi.fn();
  const readDetail = vi.fn();
  const readCodeOccurrence = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    read.mockResolvedValue({
      risks: [{ key: 'finding:1', id: '1', recordKind: 'finding' }],
      summary: {
        total: 1,
        open: 1,
        openKev: 0,
        byState: { potential: 1 },
        bySeverity: { high: 1 },
        openBySeverity: { high: 1 },
      },
    });
    readDetail.mockResolvedValue({ id: riskId, sourceKind: 'code_review' });
    readCodeOccurrence.mockResolvedValue({
      detailKind: 'code_occurrence',
      id: occurrenceId,
      canonicalRiskId: null,
      sourceKind: 'code_review',
    });
  });

  const handler = () => {
    const router = createRisksRouter({
      reader: { read },
    });
    const layer = router.stack.find((candidate) => candidate.route?.path === '/');
    return layer?.route?.stack.at(-1)?.handle as unknown as (
      req: object,
      res: object,
      next: () => void,
    ) => Promise<void>;
  };

  const response = () => ({
    json: vi.fn(),
    status: vi.fn().mockReturnThis(),
  });

  const detailHandler = () => {
    const router = createRisksRouter({
      reader: { read },
      detailReader: { read: readDetail, readCodeOccurrence },
    });
    const layer = router.stack.find((candidate) => candidate.route?.path === '/:id');
    return layer?.route?.stack.at(-1)?.handle as unknown as (
      req: object,
      res: object,
      next: () => void,
    ) => Promise<void>;
  };

  const occurrenceHandler = () => {
    const router = createRisksRouter({
      reader: { read },
      detailReader: { read: readDetail, readCodeOccurrence },
    });
    const layer = router.stack.find((candidate) => candidate.route?.path === '/code-occurrences/:id');
    return layer?.route?.stack.at(-1)?.handle as unknown as (
      req: object,
      res: object,
      next: () => void,
    ) => Promise<void>;
  };

  it('returns one read model for the requested scope', async () => {
    const res = response();

    await handler()(
      {
        user: { id: 'user-1' },
        organizationId: 'org-1',
        orgRole: 'viewer',
        query: { scopeId },
      },
      res,
      vi.fn(),
    );

    expect(read).toHaveBeenCalledWith({
      organizationId: 'org-1',
      scopeId,
      includeExposures: true,
    });
    expect(res.json).toHaveBeenCalledWith({
      risks: [{ key: 'finding:1', id: '1', recordKind: 'finding' }],
      summary: expect.objectContaining({ total: 1, open: 1 }),
    });
  });

  it('rejects an invalid scope before reading data', async () => {
    const res = response();

    await handler()(
      {
        user: { id: 'user-1' },
        organizationId: 'org-1',
        orgRole: 'viewer',
        query: { scopeId: 'not-a-uuid' },
      },
      res,
      vi.fn(),
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(read).not.toHaveBeenCalled();
  });

  it('reads a Risk with its code and exposure source', async () => {
    const res = response();

    await detailHandler()(
      {
        user: { id: 'user-1' },
        organizationId: 'org-1',
        orgRole: 'viewer',
        params: { id: riskId },
      },
      res,
      vi.fn(),
    );

    expect(readDetail).toHaveBeenCalledWith({
      organizationId: 'org-1',
      riskId,
      includeCodeSource: true,
      includeExposureSource: true,
    });
    expect(res.json).toHaveBeenCalledWith({ id: riskId, sourceKind: 'code_review' });
  });

  it('loads an unpublished code occurrence', async () => {
    const res = response();

    await occurrenceHandler()(
      {
        user: { id: 'user-1' },
        organizationId: 'org-1',
        orgRole: 'viewer',
        params: { id: occurrenceId },
      },
      res,
      vi.fn(),
    );

    expect(readCodeOccurrence).toHaveBeenCalledWith({
      organizationId: 'org-1',
      occurrenceId,
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      detailKind: 'code_occurrence',
      canonicalRiskId: null,
    }));
  });

  it('rejects an invalid occurrence id before reading it', async () => {
    const res = response();

    await occurrenceHandler()(
      {
        user: { id: 'user-1' },
        organizationId: 'org-1',
        orgRole: 'viewer',
        params: { id: 'not-a-uuid' },
      },
      res,
      vi.fn(),
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(readCodeOccurrence).not.toHaveBeenCalled();
  });
});
