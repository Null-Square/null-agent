import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { z } from 'zod';

import { ERROR_CODES, getErrorMetadata } from '@null-ai/contracts';

import { describeInvalidRequest } from '@/shared/http/invalidRequest';

const mocks = vi.hoisted(() => ({
  uuid: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

let apiError: typeof import('@/shared/http/apiError');

const buildRes = () => ({
  setHeader: vi.fn(),
  status: vi.fn().mockReturnThis(),
  json: vi.fn().mockReturnThis(),
});

describe('apiError helpers', () => {
  beforeEach(async () => {
    vi.resetModules();
    mocks.uuid.mockReturnValue('req-123');
    vi.doMock('uuid', () => ({ v4: mocks.uuid }));
    apiError = await import('@/shared/http/apiError');
    apiError.configureApiError({ isDev: true });
  });

  afterEach(() => {
    apiError.configureApiError({ isDev: false });
  });

  it('creates error bodies with optional details', () => {
    const result = apiError.createApiError({
      code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
      message: 'Missing field',
      requestId: 'req-1',
      details: { field: 'name' },
    });

    const metadata = getErrorMetadata(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED);
    expect(result).toEqual({
      code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
      message: 'Missing field',
      httpStatus: metadata.httpStatus,
      userMessage: 'Missing field',
      retryable: metadata.retryable,
      requestId: 'req-1',
      context: { field: 'name' },
    });
  });

  it('sends retry-after for rate-limited responses', () => {
    const res = buildRes();

    apiError.sendApiError(res as any, {
      code: ERROR_CODES.AUTH_RATE_LIMITED_USER,
      message: 'Too many requests',
      retryAfterMs: 2500,
    });

    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '3');
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: ERROR_CODES.AUTH_RATE_LIMITED_USER,
        httpStatus: 429,
      }),
    );
  });

  it('handles API errors with explicit codes', () => {
    const res = buildRes();

    apiError.apiErrorHandler(
      Object.assign(new Error('Bad request'), {
        code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
        status: 400,
        details: { field: 'name' },
      }),
      { requestId: 'req-123' } as any,
      res as any,
      {} as any,
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED,
        requestId: 'req-123',
        context: expect.objectContaining({ details: { field: 'name' } }),
      }),
    );
  });

  it('uses generic messaging for production errors', () => {
    apiError.configureApiError({ isDev: false });
    const res = buildRes();

    apiError.apiErrorHandler(new Error('Sensitive message'), { requestId: 'req-999' } as any, res as any, {} as any);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: ERROR_CODES.INTERNAL_UNEXPECTED,
        message: getErrorMetadata(ERROR_CODES.INTERNAL_UNEXPECTED).userMessage,
      }),
    );
  });

  it('answers a mistyped id with "not found" and a broken body with what is wrong with it', () => {
    const cases: Array<[unknown, number, string]> = [
      [Object.assign(new Error('Failed query'), { cause: { code: '22P02', message: 'invalid input syntax for type uuid: "x"' } }), 404, 'Nothing here has this id.'],
      [{ code: '22P02', message: 'invalid input syntax for type bigint: "1.5"' }, 400, 'A value in this request cannot be used.'],
      [{ code: '2201W', message: 'LIMIT must not be negative' }, 400, 'A value in this request cannot be used.'],
      [Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed' }), 400, 'The request is not valid JSON.'],
      [Object.assign(new Error('request entity too large'), { type: 'entity.too.large' }), 413, 'The request is too large.'],
    ];

    for (const [error, status, sentence] of cases) {
      const res = buildRes();
      apiError.apiErrorHandler(error, {} as any, res as any, {} as any);
      expect(res.status).toHaveBeenCalledWith(status);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ userMessage: sentence, retryable: false }));
    }
  });
});

describe('sendRouteError', () => {
  const answer = (error: unknown, headersSent = false) => {
    const res = { ...buildRes(), headersSent, end: vi.fn().mockReturnThis() };
    apiError.sendRouteError(res as any, error, 'Failed to list scopes', { scopeId: 's-1' });
    return res;
  };

  beforeEach(async () => {
    vi.resetModules();
    vi.doMock('@/shared/logger', () => ({ logger: { warn: mocks.warn, error: mocks.error } }));
    apiError = await import('@/shared/http/apiError');
    apiError.configureApiError({ isDev: false });
    mocks.warn.mockClear();
    mocks.error.mockClear();
  });

  afterEach(() => vi.doUnmock('@/shared/logger'));

  it('says a refusal in its own words', async () => {
    const { refusal } = await import('@/domains/agent-brain/domain/errors');
    const res = answer(refusal('This scope is archived.'));

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ userMessage: 'This scope is archived.' }));
    expect(mocks.warn).toHaveBeenCalledWith(
      { scopeId: 's-1', code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, reason: 'This scope is archived.' },
      'Failed to list scopes',
    );
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('keeps the details of a fault for the log', () => {
    const fault = new Error('connect ECONNREFUSED 10.0.0.5:5432');
    const res = answer(fault);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('10.0.0.5');
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ scopeId: 's-1', err: expect.objectContaining({ cause: fault }) }),
      'Failed to list scopes',
    );
  });

  it('only ends an answer that is already on its way', () => {
    const res = answer(new Error('boom'), true);

    expect(res.end).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalled();
  });
});

describe('describeInvalidRequest', () => {
  it('names the field, unless the schema says it in a sentence', () => {
    const schema = z.object({ goal: z.string().min(10, 'Write at least 10 characters.'), limit: z.number() }).strict();
    const say = (value: unknown) => describeInvalidRequest(schema.safeParse(value).error!);

    expect(say({ goal: 'short', limit: 1 })).toBe('Write at least 10 characters.');
    expect(say({ goal: 'long enough goal' })).toBe('limit: Required');
    expect(say({ goal: 'long enough goal', limit: 1, colour: 'red' })).toBe('Unknown field: colour');
  });
});
