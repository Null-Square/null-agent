import { describe, expect, it } from 'vitest';
import { ApiError, describeError, ERROR_CODES, shouldRetry, toApiError, unwrap } from './apiError';

const response = (status: number) => ({ status }) as Response;

describe('describeError', () => {
  it('says what the server said', () => {
    const error = toApiError({
      response: { status: 409, data: { code: ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, message: 'This target is already in the scope.' } },
    });

    expect(describeError(error)).toBe('This target is already in the scope.');
  });

  it('keeps the internals of the web app to the console', () => {
    expect(describeError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(
      'Something went wrong on this page. Reload it, then try again.',
    );
  });
});

describe('unwrap', () => {
  it('hands back the data', async () => {
    await expect(unwrap(Promise.resolve({ data: { id: 'a' }, response: response(200) }))).resolves.toEqual({ id: 'a' });
  });

  it('throws the server error with its status', async () => {
    const failed = unwrap(Promise.resolve({
      error: { code: ERROR_CODES.RESOURCE_NOT_FOUND, message: 'Session not found' },
      response: response(404),
    }));

    await expect(failed).rejects.toMatchObject({ status: 404, code: ERROR_CODES.RESOURCE_NOT_FOUND });
  });

  it('takes an empty error body as an error', async () => {
    await expect(unwrap(Promise.resolve({ error: '', response: response(502) }))).rejects.toMatchObject({ status: 502 });
  });
});

describe('shouldRetry', () => {
  it('asks again after a server error', () => {
    expect(shouldRetry(toApiError({ response: { status: 500 } }))).toBe(true);
  });

  it.each([400, 404, 429])('does not ask again after a %i', (status) => {
    expect(shouldRetry(toApiError({ response: { status } }))).toBe(false);
  });

  it('asks again when the server did not answer', () => {
    expect(shouldRetry(new ApiError(ERROR_CODES.NETWORK_CONNECTION_FAILED, 'Null AI is not answering.'))).toBe(true);
  });
});
