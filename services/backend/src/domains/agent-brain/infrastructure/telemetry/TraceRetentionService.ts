import { type TraceIndexRepository } from '@/domains/agent-brain/adapters/persistence/TraceIndexRepository';
import { type S3StorageService } from '@/shared/storage/S3StorageService';
import { opsMetrics } from '@/shared/metrics/opsMetrics';

const BATCH_SIZE = 200;

/**
 * Deletes recordings older than the number of days someone chose. Nothing runs until they choose one:
 * the shipped setting is 0, which keeps every recording.
 */
export class TraceRetentionService {
  constructor(
    private readonly repo: Pick<TraceIndexRepository, 'listUpdatedBefore' | 'delete'>,
    private readonly s3?: Pick<S3StorageService, 'deleteObject' | 'deletePrefix'>,
    private readonly retentionDays: number = 0,
  ) {}

  async cleanup(): Promise<void> {
    if (!this.s3 || this.retentionDays <= 0) return;
    const start = Date.now();
    const cutoff = new Date(start - this.retentionDays * 24 * 60 * 60 * 1000);
    let cleaned = 0;
    try {
      for (;;) {
        const expired = await this.repo.listUpdatedBefore(cutoff, BATCH_SIZE);
        for (const row of expired) {
          // The index row goes last: a recording that could not be deleted is found again next time.
          await Promise.all([
            this.s3.deleteObject(row.traceKey),
            this.s3.deleteObject(row.markdownKey),
            this.s3.deleteObject(row.costKey),
            this.s3.deletePrefix(row.artifactsPrefix),
          ]);
          await this.repo.delete(row.sessionId);
          cleaned += 1;
        }
        if (expired.length < BATCH_SIZE) break;
      }
    } catch (error) {
      opsMetrics.recordRetention(Date.now() - start, cleaned, 'error');
      throw error;
    }
    opsMetrics.recordRetention(Date.now() - start, cleaned, 'ok');
  }
}
