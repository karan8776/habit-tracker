import { type ReactNode, useEffect } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { BrandMark } from '../../components/icons';
import { usePageTransitions } from '../page-transitions';
import { useAuth } from './auth-context';
import { markWelcomeSeen, welcomeSeen } from '../../lib/welcome';
import { loginPathFor, safeNextPath } from './next-path';

/** Shown for the moment the app checks the session at start-up. */
export function SplashScreen() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading">
      <BrandMark className="size-12 animate-pulse" />
    </div>
  );
}

/** The app itself: only for a signed-in account. Otherwise → Log in, then back here. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === 'loading') return <SplashScreen />;
  if (state.status === 'unauthenticated') {
    // A first launch (nothing asked for but the app itself) starts with the welcome cards.
    if (location.pathname === '/' && !location.search && !welcomeSeen()) {
      return <Navigate to="/welcome" replace />;
    }
    return <Navigate to={loginPathFor(location.pathname, location.search)} replace />;
  }
  return children;
}

/**
 * Log in and Sign up: a signed-in account goes straight to the app. `allowSignedIn` is for the
 * password-reset link, which must open even on a device that is still logged in.
 */
export function GuestOnly({ allowSignedIn = false }: { allowSignedIn?: boolean }) {
  const { state } = useAuth();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  usePageTransitions();
  // Going straight to Log in or Sign up means the welcome cards aren't needed on this device.
  useEffect(() => {
    if (pathname !== '/welcome') markWelcomeSeen();
  }, [pathname]);

  if (state.status === 'loading') return <SplashScreen />;
  if (state.status === 'authenticated' && !allowSignedIn) {
    return <Navigate to={safeNextPath(params.get('next'))} replace />;
  }
  return <Outlet />;
}
