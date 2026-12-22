import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authClient, type AuthError } from '@modules/auth/api/authClient';
import { claimOwnerKey } from '@modules/auth/api/ownerLink';
import { OwnerDoor } from '@modules/auth/ui/OwnerDoor';
import { ServerWaiting } from '@modules/auth/ui/ServerWaiting';

interface AuthUser {
  id: string;
  email: string | null;
  created_at?: string;
  role?: string | null;
}

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

/** How often to ask again while the server is not ready. */
const RETRY_MS = 2_000;

/** `door`: this browser holds no owner key. `waiting`: the server cannot say who this is yet. */
type AuthState = { kind: 'loading' | 'ready' | 'door' } | { kind: 'waiting'; error: AuthError };

/**
 * The person is the computer's local owner, read once from `GET /api/auth/me`; there is no sign-in.
 * A browser without the owner key gets a 401 there and sees the door instead of the app.
 *
 * A server that does not answer is a third case, and a normal one: after the computer restarts, the
 * app's own files are served before the server behind them is up. The app waits there and opens by
 * itself, instead of opening with nobody signed in and every page refused.
 */
export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [state, setState] = useState<AuthState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const readOwner = async () => {
      await claimOwnerKey();
      const { data, error } = await authClient.getUser();
      if (!active) return;

      if (error && error.status !== 401) {
        setState({ kind: 'waiting', error });
        // A 403 is about the address this page was opened at, which asking again does not change.
        if (error.status !== 403) retry = setTimeout(() => void readOwner(), RETRY_MS);
        return;
      }
      if (data) {
        setUser({
          id: data.id,
          email: data.email,
          created_at: data.created_at,
          role: (data as { role?: string }).role ?? null,
        });
      }
      setState({ kind: error ? 'door' : 'ready' });
    };

    void readOwner();

    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, []);

  const loading = state.kind === 'loading';
  const value = useMemo(() => ({ user, loading }), [user, loading]);

  if (state.kind === 'door') return <OwnerDoor />;
  if (state.kind === 'waiting') return <ServerWaiting error={state.error} />;

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
