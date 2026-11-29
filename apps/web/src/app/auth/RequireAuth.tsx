import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { BrandMark } from '../../components/icons';
import { usePageTransitions } from '../page-transitions';
import { useAuth } from './auth-context';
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
    return <Navigate to={loginPathFor(location.pathname, location.search)} replace />;
  }
  return children;
}

/** Log in and Sign up: a signed-in account goes straight to the app. */
export function GuestOnly() {
  const { state } = useAuth();
  const [params] = useSearchParams();
  usePageTransitions();

  if (state.status === 'loading') return <SplashScreen />;
  if (state.status === 'authenticated') {
    return <Navigate to={safeNextPath(params.get('next'))} replace />;
  }
  return <Outlet />;
}
