import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isUnreachable, serverFetch, useServerReachable } from './serverReachability';

const answer = (status: number, contentType: string, body = '{}') =>
  new Response(body, { status, headers: { 'content-type': contentType } });

const stubFetch = (result: Response | Error) =>
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  }));

const failure = (): Promise<unknown> => serverFetch('/api/x').then(() => null, (error: unknown) => error);

describe('serverFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says that nothing answered, and remembers it until something does', async () => {
    const { result } = renderHook(() => useServerReachable());

    stubFetch(new TypeError('Failed to fetch'));
    await act(async () => expect(isUnreachable(await failure())).toBe(true));
    expect(result.current).toBe(false);

    // Any answer at all means that the server is there, also one that says no.
    stubFetch(answer(404, 'application/json'));
    await act(async () => expect((await serverFetch('/api/x')).status).toBe(404));
    expect(result.current).toBe(true);
  });

  it('takes the web server\'s own 502 page for a backend that is down', async () => {
    stubFetch(answer(502, 'text/html', '<h1>502 Bad Gateway</h1>'));
    expect(isUnreachable(await failure())).toBe(true);
  });

  it('passes on the backend\'s own 502, which has a reason worth showing', async () => {
    stubFetch(answer(502, 'application/json', '{"message":"The model provider failed."}'));
    expect((await serverFetch('/api/x')).status).toBe(502);
  });

  it('leaves a request that the page gave up on alone', async () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });
    stubFetch(aborted);
    expect(await failure()).toBe(aborted);
    expect(isUnreachable(aborted)).toBe(false);
  });

  it('does not take a bug in a page for a server that is down', () => {
    expect(isUnreachable(new TypeError('x is undefined'))).toBe(false);
  });
});
