import { logger } from '@/shared/logger';
import type { LifecycleManager } from './lifecycle';

/**
 * Work the worker does again and again. A round still going when the next one is due is left to
 * finish, and a round that fails is logged and tried again at the next one.
 */
export const repeat = (
  lifecycle: Pick<LifecycleManager, 'trackInterval' | 'track'>,
  options: { label: string; everyMs: number; firstAfterMs?: number },
  work: () => Promise<unknown>,
): void => {
  let going = false;
  const round = () => {
    if (going) return;
    going = true;
    void work()
      .catch((err) => logger.error({ err }, `[${options.label}] This round failed; the next one tries again`))
      .finally(() => {
        going = false;
      });
  };

  lifecycle.trackInterval(setInterval(round, options.everyMs));
  if (options.firstAfterMs !== undefined) {
    const first = setTimeout(round, options.firstAfterMs);
    lifecycle.track(() => clearTimeout(first));
  }
};
