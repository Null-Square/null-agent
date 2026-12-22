import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from './authClient';
import { api, authenticatedFetch } from '@shared/api';

vi.mock('@shared/api', () => ({
  api: {
    GET: vi.fn(),
  },
  authenticatedFetch: vi.fn(),
  apiBaseUrl: 'http://api.test',
}));

const mockApi = vi.mocked(api);
const mockAuthenticatedFetch = vi.mocked(authenticatedFetch);
type ApiGetResult = Awaited<ReturnType<typeof mockApi.GET>>;

describe('authClient', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it('reads the local owner from /api/auth/me and stores no token', async () => {
    mockApi.GET.mockResolvedValue({
      data: { user: { id: 'u1', email: 'owner@localhost', created_at: '2026-01-01T00:00:00.000Z' } },
      error: undefined,
    } as unknown as ApiGetResult);

    const result = await authClient.getUser();

    expect(mockApi.GET).toHaveBeenCalledWith('/api/auth/me');
    expect(result.error).toBeNull();
    expect(result.data?.email).toBe('owner@localhost');
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('returns the error when the owner cannot be read', async () => {
    mockApi.GET.mockResolvedValue({
      data: null,
      error: { code: 'internal.unexpected', message: 'relation "users" does not exist' },
      response: { status: 500 },
    } as unknown as ApiGetResult);

    const result = await authClient.getUser();
    expect(result.error?.message).toMatch(/^Something went wrong on the server/);
    expect(result.data).toBeNull();
  });

  it('reports a 401 when this browser does not hold the owner key', async () => {
    mockApi.GET.mockResolvedValue({
      data: null,
      error: { code: 'auth.invalid_session', message: 'Open Null AI from the link it printed when it started.' },
      response: { status: 401 },
    } as unknown as ApiGetResult);

    const result = await authClient.getUser();
    expect(result.error?.status).toBe(401);
    expect(result.data).toBeNull();
  });

  it('returns setup status based on scopes', async () => {
    mockAuthenticatedFetch
      .mockResolvedValueOnce({ profile: null })
      .mockResolvedValueOnce([]);
    const result = await authClient.getSetupStatus();

    expect(result.error).toBeNull();
    expect(result.data).toBe('pending');
  });

  it('treats a usable scope as finished setup, with no welcome step after it', async () => {
    mockAuthenticatedFetch
      .mockResolvedValueOnce({ profile: { preferences: {} } })
      .mockResolvedValueOnce([{ id: 'scope-1' }]);

    const result = await authClient.getSetupStatus();

    expect(result.error).toBeNull();
    expect(result.data).toBe('done');
  });

  it('keeps setup pending while it is under way, whatever scopes exist by then', async () => {
    mockAuthenticatedFetch.mockResolvedValueOnce({
      profile: { preferences: { onboardingProgress: { checkpoint: 2, scopeId: 'scope-1' } } },
    });

    const result = await authClient.getSetupStatus();

    expect(result.data).toBe('pending');
    expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(1);
  });

  it('says that nobody could tell when the answer does not arrive', async () => {
    mockAuthenticatedFetch.mockRejectedValueOnce(new Error('boom'));

    const result = await authClient.getSetupStatus();

    expect(result.data).toBeNull();
    expect(result.error?.message).toBeTruthy();
  });

  it('requires setup for a legacy empty scope', async () => {
    mockAuthenticatedFetch
      .mockResolvedValueOnce({ profile: { preferences: {} } })
      .mockResolvedValueOnce([{ id: 'scope-empty', targetCount: 0 }]);

    const result = await authClient.getSetupStatus();

    expect(result.data).toBe('pending');
  });

  it('counts setup that was put off as open, but not in the way', async () => {
    mockAuthenticatedFetch
      .mockResolvedValueOnce({ profile: { preferences: { onboardingPostponedAt: '2026-08-11T00:00:00.000Z' } } })
      .mockResolvedValueOnce([]);

    const result = await authClient.getSetupStatus();

    expect(result.data).toBe('postponed');
  });

  it('does not refetch the guarded scope surface after explicit completion', async () => {
    mockAuthenticatedFetch
      .mockResolvedValueOnce({
        profile: {
          preferences: {
            onboardingCompletedAt: '2026-07-26T00:00:00.000Z',
          },
        },
      });

    const result = await authClient.getSetupStatus();

    expect(result.data).toBe('done');
    expect(mockAuthenticatedFetch).toHaveBeenCalledTimes(1);
  });
});
