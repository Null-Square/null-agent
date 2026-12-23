import { toastService, type ToastOptions } from '@shared/services/toastService';
import type { StartWarning } from '../types';

/** Says that an assessment started and, when that is the case, what it leaves out. */
export const announceStart = (
  title: string,
  warnings: StartWarning[] | undefined,
  options: ToastOptions = {},
): void => {
  if (!warnings?.length) {
    toastService.success(title, options);
    return;
  }
  toastService.warning(title, { ...options, description: warnings.map(({ message }) => message).join(' ') });
};
