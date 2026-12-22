// The local owner and their profile, read from the backend API. There is no sign-in: a browser is the
// owner once it holds the owner cookie from the link Null AI prints at start (see ownerLink.ts).
import { api, authenticatedFetch } from '@shared/api';
import { describeError, toApiError, unwrap } from '@shared/lib/apiError';
import { isUnreachable } from '@shared/lib/serverReachability';

interface User {
  id: string;
  email: string | null;
  created_at: string;
}

export interface ProfileData {
  id?: string;
  user_id: string;
  full_name?: string;
  preferences?: UserPreferences;
  created_at?: string;
  updated_at?: string;
}

export interface UserPreferences {
  theme?: 'light' | 'dark' | 'system';
  language?: string;
  onboardingCompletedAt?: string;
  onboardingPostponedAt?: string;
  onboardingProgress?: {
    version: 1;
    lastCompletedStep: number;
    formData: Record<string, unknown>;
    scopeId: string | null;
    targetId: string | null;
    updatedAt: string;
  };
}

/** Setup comes before every other page while it is pending, and is still there once it was put off. */
export type SetupStatus = 'pending' | 'postponed' | 'done';

// Typed API response shapes
interface UserResponse { user?: User | null }
interface ProfileResponse { profile?: ProfileData | null }
interface ScopeSummary {
  id: string;
  targetCount?: number;
}

export interface AuthError {
  message: string;
  status?: number;
  /** Nothing answered: the server is stopped or still starting. */
  unreachable?: boolean;
}

class AuthClient {
  async getUser(): Promise<{ error: AuthError | null; data?: User | null }> {
    try {
      const data = await unwrap(api.GET('/api/auth/me'));
      return { error: null, data: (data as UserResponse)?.user ?? null };
    } catch (error: unknown) {
      return {
        error: {
          message: describeError(error),
          status: toApiError(error).status,
          unreachable: isUnreachable(error),
        },
        data: null,
      };
    }
  }

  async getProfile(): Promise<ProfileData | null> {
    const response = await authenticatedFetch<ProfileResponse>('/api/profile');
    return response?.profile ?? null;
  }

  async updateProfile(changes: Partial<Omit<ProfileData, 'user_id'>>): Promise<void> {
    await authenticatedFetch<ProfileResponse>('/api/profile', { method: 'PUT', body: JSON.stringify(changes) });
  }

  async getSetupStatus(): Promise<{ error: AuthError | null; data: SetupStatus | null }> {
    try {
      const profile = await this.getProfile();
      const { onboardingCompletedAt, onboardingPostponedAt, onboardingProgress } = profile?.preferences ?? {};
      if (onboardingCompletedAt) return { error: null, data: 'done' };

      // Installations from before the completion mark: a scope with a target means it is behind them.
      if (!onboardingProgress) {
        const scopes = await authenticatedFetch<ScopeSummary[]>('/api/app/scopes');
        const hasTarget = scopes?.some(({ targetCount }) => targetCount === undefined || targetCount > 0);
        if (hasTarget) return { error: null, data: 'done' };
      }
      return { error: null, data: onboardingPostponedAt ? 'postponed' : 'pending' };
    } catch (error: unknown) {
      return { error: { message: describeError(error) }, data: null };
    }
  }
}

// Export a singleton instance
export const authClient = new AuthClient();

export default authClient;
