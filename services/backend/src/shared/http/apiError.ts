/**
 * Standardized API Error Response
 *
 * Uses the AppError/SerializedApiError contract from @null-ai/contracts.
 */

import type { Request, Response, NextFunction } from 'express';
import { AppError, ErrorSerializer, isAppError, toAppError } from '@/domains/agent-brain/domain/errors';
import { ERROR_CODES, type ErrorCodeValue, type SerializedApiError } from '@null-ai/contracts';
import { logger } from '@/shared/logger';

/** Standard API error shape */
export type ApiErrorBody = SerializedApiError;

let defaultIsDev = false;

export const configureApiError = (options: { isDev: boolean }): void => {
    defaultIsDev = options.isDev;
};

const resolveIsDev = (req?: Request, res?: Response, explicit?: boolean): boolean => {
    if (typeof explicit === 'boolean') {
        return explicit;
    }
    if (res?.app?.locals?.isDev !== undefined) {
        return Boolean(res.app.locals.isDev);
    }
    if (req?.app?.locals?.isDev !== undefined) {
        return Boolean(req.app.locals.isDev);
    }
    return defaultIsDev;
};

/**
 * Create a standardized API error response body
 */
export function createApiError(params: {
    code: ErrorCodeValue;
    message: string;
    status?: number;
    requestId?: string;
    context?: Record<string, unknown>;
    details?: Record<string, unknown>;
    retryAfterMs?: number;
    userMessage?: string;
    isDev?: boolean;
}): ApiErrorBody {
    const context = params.context ?? params.details;
    const appError = new AppError(params.code, params.message, {
        httpStatus: params.status,
        userMessage: params.userMessage,
        retryAfterMs: params.retryAfterMs,
        context,
    });

    return ErrorSerializer.serialize(appError, params.requestId, { isDev: resolveIsDev(undefined, undefined, params.isDev) });
}

/**
 * Send a standardized error response
 */
export function sendApiError(
    res: Response,
    params: {
        code: ErrorCodeValue;
        message: string;
        status?: number;
        requestId?: string;
        context?: Record<string, unknown>;
        details?: Record<string, unknown>;
        retryAfterMs?: number;
        userMessage?: string;
        isDev?: boolean;
    },
): Response {
    const body = createApiError({ ...params, isDev: resolveIsDev(undefined, res, params.isDev) });
    const status = body.httpStatus;

    // Add Retry-After header for rate limiting
    if (status === 429 && body.retryAfterMs) {
        const retryAfterSeconds = Math.ceil(Number(body.retryAfterMs) / 1000);
        res.setHeader('Retry-After', retryAfterSeconds.toString());
    }

    return res.status(status).json(body);
}

/** The error and everything it was raised from: a query builder wraps the error of its database. */
const causesOf = (error: unknown): Array<Record<string, unknown>> => {
    const chain: Array<Record<string, unknown>> = [];
    for (let link = error; typeof link === 'object' && link !== null && chain.length < 5; ) {
        chain.push(link as Record<string, unknown>);
        link = (link as { cause?: unknown }).cause;
    }
    return chain;
};

/**
 * Postgres errors about a value it was handed: not of the type of its column, too large a number,
 * no date, a negative limit or offset.
 */
const UNUSABLE_VALUE_CODES = new Set(['22P02', '22003', '22007', '22008', '2201W', '2201X']);

/**
 * A caller's mistake that a library reports in its own words, or null.
 *
 * Without this, a mistyped id and a broken body come back as a fault of the server, which the
 * person can do nothing about and the app asks for again.
 */
const callerMistake = (error: unknown): AppError | null => {
    if (isAppError(error)) return null;

    for (const link of causesOf(error)) {
        if (UNUSABLE_VALUE_CODES.has(String(link.code))) {
            const cause = error as Error;
            return /type uuid/.test(String(link.message))
                ? new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 'Nothing here has this id.', { cause })
                : new AppError(ERROR_CODES.VALIDATION_INVALID_FORMAT, 'A value in this request cannot be used.', { cause });
        }
        // body-parser
        if (link.type === 'entity.parse.failed') {
            return new AppError(ERROR_CODES.VALIDATION_INVALID_JSON, 'The request is not valid JSON.');
        }
        if (link.type === 'entity.too.large') {
            return new AppError(ERROR_CODES.VALIDATION_OUT_OF_RANGE, 'The request is too large.', { httpStatus: 413 });
        }
    }
    return null;
};

/** An upload that multer refused, in words, or null when the upload is not what failed. */
export const uploadRefusal = (error: unknown, maxBytes: number): AppError | null => {
    if (!(error instanceof Error) || error.name !== 'MulterError') return null;
    return (error as { code?: unknown }).code === 'LIMIT_FILE_SIZE'
        ? new AppError(
              ERROR_CODES.VALIDATION_OUT_OF_RANGE,
              `This file is too large. The limit is ${Math.floor(maxBytes / (1024 * 1024))} MB.`,
              { httpStatus: 413 },
          )
        : new AppError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, `The upload was refused: ${error.message}.`);
};

/**
 * Answers a request that could not be done.
 *
 * What the app refused on purpose (a field is missing, the scope is archived) goes out in the words
 * it was refused with. Anything else is a fault on this side: the log gets all of it, and the caller
 * learns only what did not happen.
 *
 * @param failure What did not happen, for the log and for developers: "Failed to list scopes".
 */
export function sendRouteError(
    res: Response,
    error: unknown,
    failure: string,
    context: Record<string, unknown> = {},
): Response {
    const known = callerMistake(error) ?? toAppError(error);

    // The answer is already on its way: all that is left is to end it and to say what happened.
    if (res.headersSent) {
        logger.error({ ...context, err: known }, failure);
        return res.end();
    }

    if (known.httpStatus < 500) {
        logger.warn({ ...context, code: known.code, reason: known.message }, failure);
        return sendApiError(res, {
            code: known.code,
            message: known.message,
            status: known.httpStatus,
            context: known.context,
            retryAfterMs: known.retryAfterMs,
            userMessage: known.userMessage,
        });
    }

    logger.error({ ...context, err: known }, failure);
    return sendApiError(res, {
        code: known.code,
        message: failure,
        status: known.httpStatus,
        retryAfterMs: known.retryAfterMs,
        userMessage: known.userMessage,
    });
}

/**
 * Express error handler middleware that uses standardized responses
 */
export function apiErrorHandler(
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction,
): void {
    const requestId = req.requestId ?? res.locals?.requestId;
    const response = ErrorSerializer.serialize(callerMistake(err) ?? err, requestId, { isDev: resolveIsDev(req, res) });

    if (response.httpStatus === 429 && response.retryAfterMs) {
        res.setHeader('Retry-After', Math.ceil(response.retryAfterMs / 1000).toString());
    }

    res.status(response.httpStatus).json(response);
}
