import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TraceRetentionService } from '@/domains/agent-brain/infrastructure/telemetry';
import { opsMetrics } from '@/shared/metrics/opsMetrics';

const DAY_MS = 24 * 60 * 60 * 1000;
const recording = (sessionId: string) => ({
  sessionId,
  traceKey: `${sessionId}/trace.ndjson`,
  markdownKey: `${sessionId}/trace.md`,
  costKey: `${sessionId}/cost.md`,
  artifactsPrefix: `${sessionId}/artifacts/`,
});

const setup = (batches: Array<Array<ReturnType<typeof recording>>>) => {
  const repo = {
    listUpdatedBefore: vi.fn(async () => (batches.shift() ?? []) as never),
    delete: vi.fn(async () => undefined),
  };
  const s3 = {
    deleteObject: vi.fn(async () => undefined),
    deletePrefix: vi.fn(async () => undefined),
  };
  const recordRetention = vi.spyOn(opsMetrics, 'recordRetention').mockImplementation(() => undefined);
  return { repo, s3, recordRetention };
};

describe('TraceRetentionService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps every recording when no number of days was chosen', async () => {
    const { repo, s3 } = setup([[recording('old')]]);

    await new TraceRetentionService(repo, s3, 0).cleanup();

    expect(repo.listUpdatedBefore).not.toHaveBeenCalled();
    expect(s3.deleteObject).not.toHaveBeenCalled();
  });

  it('does nothing without a store', async () => {
    const { repo } = setup([[recording('old')]]);

    await new TraceRetentionService(repo, undefined, 14).cleanup();

    expect(repo.listUpdatedBefore).not.toHaveBeenCalled();
  });

  it('deletes what is older than the chosen age, then forgets it', async () => {
    const { repo, s3, recordRetention } = setup([[recording('old')]]);

    await new TraceRetentionService(repo, s3, 14).cleanup();

    const cutoff = (repo.listUpdatedBefore.mock.calls[0] as unknown as [Date])[0];
    expect(Math.abs(Date.now() - 14 * DAY_MS - cutoff.getTime())).toBeLessThan(5_000);
    expect(s3.deleteObject.mock.calls.flat()).toEqual(['old/trace.ndjson', 'old/trace.md', 'old/cost.md']);
    expect(s3.deletePrefix).toHaveBeenCalledWith('old/artifacts/');
    expect(repo.delete).toHaveBeenCalledWith('old');
    expect(recordRetention).toHaveBeenCalledWith(expect.any(Number), 1, 'ok');
  });

  it('goes on past the first batch', async () => {
    const first = Array.from({ length: 200 }, (_, index) => recording(`a${index}`));
    const { repo, s3, recordRetention } = setup([first, [recording('last')]]);

    await new TraceRetentionService(repo, s3, 14).cleanup();

    expect(repo.delete).toHaveBeenCalledTimes(201);
    expect(recordRetention).toHaveBeenCalledWith(expect.any(Number), 201, 'ok');
  });

  it('keeps the entry of a recording it could not delete, and reports the failure', async () => {
    const { repo, s3, recordRetention } = setup([[recording('old')]]);
    s3.deletePrefix.mockRejectedValue(new Error('boom'));

    await expect(new TraceRetentionService(repo, s3, 14).cleanup()).rejects.toThrow('boom');

    expect(repo.delete).not.toHaveBeenCalled();
    expect(recordRetention).toHaveBeenCalledWith(expect.any(Number), 0, 'error');
  });
});
