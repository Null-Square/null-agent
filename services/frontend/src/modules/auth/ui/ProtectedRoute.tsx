import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@modules/auth";
import { authClient, type SetupStatus } from "@modules/auth/api/authClient";
import { useBootScreen } from '@null-ai/design-tokens/ui';

/**
 * The local owner is always signed in, so the only question here is setup: until it is done or
 * put off it comes before every page, and once it is done /setup leads home.
 */
export const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const setupPath = location.pathname.startsWith('/onboarding') || location.pathname.startsWith('/setup');
  /* An answer counts on the side of setup it was asked on. Finishing setup leads home, and the
     answer from before that would send the person straight back. */
  const [answer, setAnswer] = useState<{ setupPath: boolean; setup: SetupStatus | null } | null>(null);
  const isChecking = answer?.setupPath !== setupPath;

  useEffect(() => {
    if (!user || loading) return undefined;
    let cancelled = false;

    void authClient.getSetupStatus().then(({ data }) => {
      if (!cancelled) setAnswer({ setupPath, setup: data });
    });

    return () => {
      cancelled = true;
    };
  }, [user, loading, setupPath]);

  /* Two separate stages of the same boot, so two keys — the screen must not
     blink in the gap where the owner has resolved and the setup check has not
     started. */
  useBootScreen(loading, 'auth');
  useBootScreen(!loading && Boolean(user) && isChecking, 'setup-check');

  if (loading) return null;

  /* `AuthProvider` opens the app only once it knows the owner, so this is a
     page outside it (a test, a preview): show it rather than a sign-in that
     does not exist. */
  if (!user) return <>{children}</>;

  if (isChecking) return null;

  // Without an answer the page opens, and says itself what it could not read.
  if (answer.setup === 'pending' && !setupPath) return <Navigate to="/setup" replace />;
  if (answer.setup === 'done' && setupPath) return <Navigate to="/" replace />;

  return <>{children}</>;
};

export default ProtectedRoute;
