/**
 * Error Code Types
 * 
 * Single source of truth for error codes used by the backend and the frontend.
 * Following OpenAI, Stripe, and Google Cloud patterns.
 * Format: DOMAIN.CATEGORY[.SPECIFIC]
 */

import { z } from 'zod';

// =============================================================================
// Error Categories
// =============================================================================

export const ERROR_CATEGORIES = [
  'auth',       // Authentication & Authorization
  'llm',        // LLM Provider Errors
  'session',    // Session Management
  'tool',       // Tool Execution
  'validation', // Input Validation
  'resource',   // Resource Management
  'gating',     // Features switched off on this server
  'network',    // Network/Connection
  'internal',   // Internal Errors
] as const;

export const errorCategorySchema = z.enum(ERROR_CATEGORIES);
export type ErrorCategory = z.infer<typeof errorCategorySchema>;

// =============================================================================
// Error Codes
// =============================================================================

export const ERROR_CODES = {
  // Authentication & Authorization
  AUTH_INVALID_API_KEY: 'auth.invalid_api_key',
  AUTH_INSUFFICIENT_PERMISSIONS: 'auth.insufficient_permissions',
  AUTH_RATE_LIMITED_USER: 'auth.rate_limited_user',
  AUTH_INVALID_SESSION: 'auth.invalid_session',

  // LLM Provider Errors
  LLM_NOT_CONNECTED: 'llm.not_connected',
  LLM_PROVIDER_UNAVAILABLE: 'llm.provider_unavailable',
  LLM_RATE_LIMIT_EXCEEDED: 'llm.rate_limit_exceeded',
  LLM_OUT_OF_CREDIT: 'llm.out_of_credit',
  LLM_REQUEST_REFUSED: 'llm.request_refused',
  LLM_CONTEXT_LENGTH_EXCEEDED: 'llm.context_length_exceeded',
  LLM_CONTENT_FILTER_TRIGGERED: 'llm.content_filter_triggered',
  LLM_INVALID_MODEL: 'llm.invalid_model',
  LLM_TIMEOUT: 'llm.timeout',
  LLM_RESPONSE_PARSE_ERROR: 'llm.response_parse_error',

  // Session Management
  SESSION_NOT_FOUND: 'session.not_found',
  SESSION_VERSION_CONFLICT: 'session.version_conflict',
  SESSION_EXPIRED: 'session.expired',
  SESSION_TERMINATED: 'session.terminated',
  SESSION_INVALID_STATE: 'session.invalid_state',
  SESSION_LOCKED: 'session.locked',

  // Tool Execution
  TOOL_EXECUTION_FAILED: 'tool.execution_failed',
  TOOL_TIMEOUT: 'tool.timeout',
  TOOL_APPROVAL_DENIED: 'tool.approval_denied',
  TOOL_APPROVAL_PENDING: 'tool.approval_pending',
  TOOL_SANDBOX_ERROR: 'tool.sandbox_error',
  TOOL_INVALID_ARGUMENTS: 'tool.invalid_arguments',
  TOOL_NOT_FOUND: 'tool.not_found',

  // Input Validation
  VALIDATION_MISSING_REQUIRED: 'validation.missing_required',
  VALIDATION_INVALID_FORMAT: 'validation.invalid_format',
  VALIDATION_OUT_OF_RANGE: 'validation.out_of_range',
  VALIDATION_CONSTRAINT_VIOLATED: 'validation.constraint_violated',
  VALIDATION_INVALID_JSON: 'validation.invalid_json',

  // Scope Authorization
  SCOPE_TARGET_UNVERIFIED: 'scope.target_unverified',

  // Resource Management
  RESOURCE_NOT_FOUND: 'resource.not_found',
  RESOURCE_QUOTA_EXCEEDED: 'resource.quota_exceeded',
  RESOURCE_CREDITS_EXHAUSTED: 'resource.credits_exhausted',
  RESOURCE_LIMIT_REACHED: 'resource.limit_reached',

  // Network/Connection
  NETWORK_CONNECTION_FAILED: 'network.connection_failed',
  NETWORK_TIMEOUT: 'network.timeout',
  NETWORK_DNS_ERROR: 'network.dns_error',
  NETWORK_SSL_ERROR: 'network.ssl_error',

  // Features switched off on this server
  GATING_FEATURE_NOT_AVAILABLE: 'gating.feature_not_available',

  // Internal Errors
  INTERNAL_UNEXPECTED: 'internal.unexpected',
  INTERNAL_CONFIGURATION: 'internal.configuration',
  INTERNAL_DEPENDENCY_FAILED: 'internal.dependency_failed',
} as const;

export type ErrorCodeKey = keyof typeof ERROR_CODES;
export type ErrorCodeValue = typeof ERROR_CODES[ErrorCodeKey];

// =============================================================================
// Error Metadata
// =============================================================================

export interface ErrorMetadata {
  httpStatus: number;
  retryable: boolean;
  /** What a person reads when the error carries no sentence of its own. */
  userMessage: string;
}

/** What each error code means over HTTP, and the sentence it falls back to. */
export const ERROR_METADATA: Record<ErrorCodeValue, ErrorMetadata> = {
  // Auth errors - 401/403/429
  [ERROR_CODES.AUTH_INVALID_API_KEY]: {
    httpStatus: 401,
    retryable: false,
    userMessage: 'This key was not accepted. Check it, then try again.',
  },
  [ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS]: {
    httpStatus: 403,
    retryable: false,
    userMessage: 'You are not allowed to do this.',
  },
  [ERROR_CODES.AUTH_RATE_LIMITED_USER]: {
    httpStatus: 429,
    retryable: true,
    userMessage: 'Too many requests in a short time. Wait a moment, then try again.',
  },
  [ERROR_CODES.AUTH_INVALID_SESSION]: {
    httpStatus: 401,
    retryable: false,
    userMessage: 'This browser is not signed in. Open Null AI again from its link.',
  },

  // LLM errors - 400/402/409/429/503/504
  [ERROR_CODES.LLM_NOT_CONNECTED]: {
    httpStatus: 409,
    retryable: false,
    userMessage: 'No model is connected yet. Connect one in Settings, then try again.',
  },
  [ERROR_CODES.LLM_PROVIDER_UNAVAILABLE]: {
    httpStatus: 503,
    retryable: true,
    userMessage: 'The model provider is not answering. Try again in a moment.',
  },
  [ERROR_CODES.LLM_RATE_LIMIT_EXCEEDED]: {
    httpStatus: 429,
    retryable: true,
    userMessage: 'The model provider is limiting requests. Wait a moment, then try again.',
  },
  [ERROR_CODES.LLM_OUT_OF_CREDIT]: {
    httpStatus: 402,
    retryable: false,
    userMessage: 'Your account with the model provider has no credit left. Add credit there or connect another model, then go on.',
  },
  [ERROR_CODES.LLM_REQUEST_REFUSED]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'The model provider refused the request. Try again or connect another model; the server log has its answer.',
  },
  [ERROR_CODES.LLM_CONTEXT_LENGTH_EXCEEDED]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'This is too long for the connected model.',
  },
  [ERROR_CODES.LLM_CONTENT_FILTER_TRIGGERED]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'The content filter of the model provider refused this.',
  },
  [ERROR_CODES.LLM_INVALID_MODEL]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'The model provider does not know this model.',
  },
  [ERROR_CODES.LLM_TIMEOUT]: {
    httpStatus: 504,
    retryable: true,
    userMessage: 'The model took too long to answer. Try again.',
  },
  [ERROR_CODES.LLM_RESPONSE_PARSE_ERROR]: {
    httpStatus: 500,
    retryable: true,
    userMessage: 'The model sent an answer that could not be read. Try again.',
  },

  // Session errors - 404/409/410/423
  [ERROR_CODES.SESSION_NOT_FOUND]: {
    httpStatus: 404,
    retryable: false,
    userMessage: 'This session is not here any more.',
  },
  [ERROR_CODES.SESSION_VERSION_CONFLICT]: {
    httpStatus: 409,
    retryable: true,
    userMessage: 'This session changed in the meantime. Reload the page, then try again.',
  },
  [ERROR_CODES.SESSION_EXPIRED]: {
    httpStatus: 410,
    retryable: false,
    userMessage: 'This session has ended.',
  },
  [ERROR_CODES.SESSION_TERMINATED]: {
    httpStatus: 410,
    retryable: false,
    userMessage: 'This session has ended.',
  },
  [ERROR_CODES.SESSION_INVALID_STATE]: {
    httpStatus: 409,
    retryable: false,
    userMessage: 'This session cannot do that right now.',
  },
  [ERROR_CODES.SESSION_LOCKED]: {
    httpStatus: 423,
    retryable: true,
    userMessage: 'This session is busy. Wait a moment, then try again.',
  },

  // Tool errors - 202/400/403/404/500/504
  [ERROR_CODES.TOOL_EXECUTION_FAILED]: {
    httpStatus: 500,
    retryable: true,
    userMessage: 'A tool failed. Try again.',
  },
  [ERROR_CODES.TOOL_TIMEOUT]: {
    httpStatus: 504,
    retryable: true,
    userMessage: 'A tool took too long and was stopped.',
  },
  [ERROR_CODES.TOOL_APPROVAL_DENIED]: {
    httpStatus: 403,
    retryable: false,
    userMessage: 'This tool call was denied.',
  },
  [ERROR_CODES.TOOL_APPROVAL_PENDING]: {
    httpStatus: 202,
    retryable: false,
    userMessage: 'Waiting for your approval.',
  },
  [ERROR_CODES.TOOL_SANDBOX_ERROR]: {
    httpStatus: 500,
    retryable: true,
    userMessage: 'The sandbox reported a problem. Try again.',
  },
  [ERROR_CODES.TOOL_INVALID_ARGUMENTS]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'A tool was called with arguments it does not accept.',
  },
  [ERROR_CODES.TOOL_NOT_FOUND]: {
    httpStatus: 404,
    retryable: false,
    userMessage: 'This tool does not exist.',
  },

  // Validation errors - 400
  [ERROR_CODES.VALIDATION_MISSING_REQUIRED]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'Something required is missing.',
  },
  [ERROR_CODES.VALIDATION_INVALID_FORMAT]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'Something is not in the expected format.',
  },
  [ERROR_CODES.VALIDATION_OUT_OF_RANGE]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'A value is too large or too small.',
  },
  [ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'This is not allowed as it is.',
  },
  [ERROR_CODES.VALIDATION_INVALID_JSON]: {
    httpStatus: 400,
    retryable: false,
    userMessage: 'The request is not valid JSON.',
  },

  // Scope authorization - 403
  [ERROR_CODES.SCOPE_TARGET_UNVERIFIED]: {
    httpStatus: 403,
    retryable: false,
    userMessage: 'Verify a target of this scope first.',
  },

  // Resource errors - 402/404/429
  [ERROR_CODES.RESOURCE_NOT_FOUND]: {
    httpStatus: 404,
    retryable: false,
    userMessage: 'This is not here any more.',
  },
  [ERROR_CODES.RESOURCE_QUOTA_EXCEEDED]: {
    httpStatus: 429,
    retryable: true,
    userMessage: 'There is no room left for this.',
  },
  [ERROR_CODES.RESOURCE_CREDITS_EXHAUSTED]: {
    httpStatus: 402,
    retryable: false,
    userMessage: 'Your account at the model provider is out of credit. Add credit there, then continue.',
  },
  [ERROR_CODES.RESOURCE_LIMIT_REACHED]: {
    httpStatus: 429,
    retryable: false,
    userMessage: 'A limit was reached. Wait for running work to finish, then try again.',
  },

  // Network errors - 503/504
  [ERROR_CODES.NETWORK_CONNECTION_FAILED]: {
    httpStatus: 503,
    retryable: true,
    userMessage: 'The connection failed. Check the network, then try again.',
  },
  [ERROR_CODES.NETWORK_TIMEOUT]: {
    httpStatus: 504,
    retryable: true,
    userMessage: 'The connection took too long. Try again.',
  },
  [ERROR_CODES.NETWORK_DNS_ERROR]: {
    httpStatus: 503,
    retryable: true,
    userMessage: 'This name could not be found on the network.',
  },
  [ERROR_CODES.NETWORK_SSL_ERROR]: {
    httpStatus: 503,
    retryable: false,
    userMessage: 'A secure connection was not possible.',
  },

  // Gating errors - 403
  [ERROR_CODES.GATING_FEATURE_NOT_AVAILABLE]: {
    httpStatus: 403,
    retryable: false,
    userMessage: 'This is switched off on this server.',
  },

  // Internal errors - 500/503
  [ERROR_CODES.INTERNAL_UNEXPECTED]: {
    httpStatus: 500,
    retryable: true,
    userMessage: 'Something went wrong on the server. Try again; if it happens again, the server log says why.',
  },
  [ERROR_CODES.INTERNAL_CONFIGURATION]: {
    httpStatus: 500,
    retryable: false,
    userMessage: 'The server is not set up for this. The server log says what is missing.',
  },
  [ERROR_CODES.INTERNAL_DEPENDENCY_FAILED]: {
    httpStatus: 503,
    retryable: true,
    userMessage: 'Something Null AI depends on is not answering. Try again in a moment.',
  },
};

/**
 * Whether an error of this code is a refusal: something the app decided and wrote a sentence about
 * ("This scope is archived."). That sentence is what a person has to read, so it stands in for the
 * stock one. Every other message may quote a database, a provider or a stack, and stays in the log.
 */
export function speaksForItself(code: string): boolean {
  return /^(validation|resource|scope|gating)\./.test(code) || code === ERROR_CODES.INTERNAL_CONFIGURATION;
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get metadata for an error code.
 */
export function getErrorMetadata(code: ErrorCodeValue): ErrorMetadata {
  return ERROR_METADATA[code] ?? ERROR_METADATA[ERROR_CODES.INTERNAL_UNEXPECTED];
}

/**
 * Check if an error code is retryable.
 */
export function isRetryableCode(code: ErrorCodeValue): boolean {
  return getErrorMetadata(code).retryable;
}

/**
 * Get HTTP status for an error code.
 */
export function getHttpStatus(code: ErrorCodeValue): number {
  return getErrorMetadata(code).httpStatus;
}

/**
 * Get user-safe message for an error code.
 */
export function getUserMessage(code: ErrorCodeValue): string {
  return getErrorMetadata(code).userMessage;
}

/**
 * Extract category from error code (e.g., 'llm' from 'llm.rate_limit_exceeded').
 */
export function getErrorCategory(code: string): ErrorCategory | undefined {
  const category = code.split('.')[0];
  if (ERROR_CATEGORIES.includes(category as ErrorCategory)) {
    return category as ErrorCategory;
  }
  return undefined;
}

// =============================================================================
// Client-Side Error Types (for the Frontend)
// =============================================================================

/**
 * Base error context interface for debugging across all services.
 */
export interface BaseErrorContext {
  /** Request/correlation ID for tracing */
  requestId?: string;
  /** Session ID if applicable */
  sessionId?: string;
  /** Additional context data */
  [key: string]: unknown;
}

/**
 * Serialized error format for API responses.
 * Matches backend AppError.toJSON() output.
 */
export interface SerializedApiError {
  code: string;
  message: string;
  httpStatus: number;
  userMessage: string;
  retryable: boolean;
  retryAfterMs?: number;
  requestId?: string;
  context?: Record<string, unknown>;
}

/**
 * Client-side error class for the frontend.
 *
 * `userMessage` is the sentence to show. It is the server's own when the server sent one, and the
 * app's own when the app refused before asking.
 */
export class ClientApiError extends Error {
  /** Machine-readable error code */
  readonly code: ErrorCodeValue;
  /** HTTP status code */
  readonly status: number;
  /** User-safe message (no technical details) */
  readonly userMessage: string;
  /** Whether client should retry */
  readonly retryable: boolean;
  /** Original API response if available */
  readonly response?: SerializedApiError;
  /** Marker for type checking */
  readonly isClientApiError = true;

  constructor(
    code: ErrorCodeValue,
    message: string,
    status?: number,
    response?: SerializedApiError
  ) {
    super(message);
    this.name = 'ClientApiError';
    this.code = code;
    const meta = getErrorMetadata(code);
    this.status = status ?? meta.httpStatus;
    this.userMessage =
      response?.userMessage || (code === ERROR_CODES.INTERNAL_UNEXPECTED ? '' : message) || meta.userMessage;
    this.retryable = meta.retryable;
    this.response = response;
  }
}

/**
 * Type guard to check if an error is a ClientApiError.
 */
export function isClientApiError(error: unknown): error is ClientApiError {
  return (
    error instanceof ClientApiError ||
    (typeof error === 'object' &&
      error !== null &&
      (error as ClientApiError).isClientApiError === true)
  );
}

/** What a failed request looks like before it is understood: a status, and whatever came with it. */
interface FailedRequest {
  response?: { status?: number; data?: unknown };
  status?: number;
  message?: string;
}

const ERROR_CODE_VALUES: ReadonlySet<string> = new Set(Object.values(ERROR_CODES));

const isErrorCode = (value: unknown): value is ErrorCodeValue =>
  typeof value === 'string' && ERROR_CODE_VALUES.has(value);

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

/** The closest code for an answer that names none, such as the page of a web server in between. */
function errorCodeForStatus(status: number): ErrorCodeValue {
  switch (status) {
    case 401: return ERROR_CODES.AUTH_INVALID_SESSION;
    case 402: return ERROR_CODES.RESOURCE_CREDITS_EXHAUSTED;
    case 403: return ERROR_CODES.AUTH_INSUFFICIENT_PERMISSIONS;
    case 404: return ERROR_CODES.RESOURCE_NOT_FOUND;
    case 409: return ERROR_CODES.SESSION_VERSION_CONFLICT;
    case 413: return ERROR_CODES.VALIDATION_OUT_OF_RANGE;
    case 429: return ERROR_CODES.AUTH_RATE_LIMITED_USER;
    default: return status >= 500 ? ERROR_CODES.INTERNAL_UNEXPECTED : ERROR_CODES.VALIDATION_INVALID_FORMAT;
  }
}

/** Any thrown value as a ClientApiError: a failed request, one of ours, or a bug in the page. */
export function parseClientApiError(error: unknown): ClientApiError {
  if (isClientApiError(error)) {
    return error;
  }

  if (typeof error === 'object' && error !== null && ('response' in error || 'status' in error)) {
    const failed = error as FailedRequest;
    const status = failed.response?.status ?? failed.status ?? 500;
    const body = failed.response?.data;
    const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
    const code = isErrorCode(data.code) ? data.code : errorCodeForStatus(status);
    const message = textOf(data.message) ?? textOf(data.error) ?? textOf(failed.message);
    const serialized = 'httpStatus' in data ? (data as unknown as SerializedApiError) : undefined;

    return new ClientApiError(code, message ?? getUserMessage(code), status, serialized);
  }

  const message = error instanceof Error ? error.message : textOf(error);
  return new ClientApiError(
    ERROR_CODES.INTERNAL_UNEXPECTED,
    message ?? getUserMessage(ERROR_CODES.INTERNAL_UNEXPECTED),
    500,
  );
}
