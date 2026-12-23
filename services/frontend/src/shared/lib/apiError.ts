/**
 * What a failed request means, and how to say it.
 *
 * Every request layer throws an `ApiError`. A page shows `describeError(error)`: one sentence that
 * says what is wrong and, where it helps, what to do about it. `message` is for the console.
 */

import {
  ClientApiError,
  ERROR_CODES,
  isClientApiError,
  parseClientApiError,
  type ErrorCodeValue,
  type SerializedApiError,
} from '@null-ai/contracts';

export {
  ClientApiError as ApiError,
  ERROR_CODES,
  isClientApiError as isApiError,
  parseClientApiError as toApiError,
};
export type { ErrorCodeValue, SerializedApiError };

/** The sentence to show a person when something failed. */
export const describeError = (error: unknown): string =>
  isClientApiError(error)
    ? error.userMessage
    : 'Something went wrong on this page. Reload it, then try again.';

/**
 * The data of a typed `api` call, or the server's own error with its status and message.
 *
 * The typed client hands back `error` as the bare response body. That alone does not say what the
 * status was, so a record that is gone would read as a server that crashed, and be asked for again.
 */
export const unwrap = async <T>(
  call: Promise<{ data?: T; error?: unknown; response?: Response }>,
): Promise<T> => {
  const { data, error, response } = await call;
  // An error with an empty body arrives as '', which is still an error.
  if (error !== undefined && error !== null) {
    throw parseClientApiError({ response: { status: response?.status ?? 500, data: error } });
  }
  return data as T;
};

/**
 * Whether asking again can help. A rate limit is excluded on purpose: a retry spends the next
 * window's budget and keeps the caller limited for longer (see RETRY_STATUSES in api/client.ts).
 */
export const shouldRetry = (error: unknown): boolean => parseClientApiError(error).status >= 500;
