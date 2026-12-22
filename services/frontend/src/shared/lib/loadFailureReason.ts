import { toApiError } from './apiError';

/** Why a request failed, in words that say what to do about it. */
export const loadFailureReason = (error: unknown): string => {
  const { status, message } = toApiError(error);
  if (status === 401) return 'This browser is not signed in. Open Null AI again from its link.';
  if (status === 429) return 'Too many requests in a short time. Wait a moment, then try again.';
  return message;
};
