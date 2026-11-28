import type { LoginRequest, RegisterRequest } from '@habit/shared';
import { createContext, useContext } from 'react';
import type { RememberedAccount } from '../../api/auth-session';

/**
 * - `loading`: checking the session at start-up
 * - `authenticated`: `offline` means the session couldn't be checked (no connection), so the app
 *   opened with the remembered account and its cached data
 * - `unauthenticated`: `reason` says why, for the Log in screen
 */
export type AuthState =
  | { status: 'loading' }
  | { status: 'authenticated'; user: RememberedAccount; offline?: boolean }
  | { status: 'unauthenticated'; reason?: SignedOutReason };

/**
 * - `ended`: the server ended the session (signed out from another device, expired…)
 * - `logged-out`: the user logged out · `deleted`: the account was deleted
 * - `offline`: couldn't check for a session because there is no connection
 */
export type SignedOutReason = 'ended' | 'logged-out' | 'deleted' | 'offline';

export interface AuthContextValue {
  state: AuthState;
  login: (input: Omit<LoginRequest, 'deviceName'>) => Promise<void>;
  register: (input: Omit<RegisterRequest, 'deviceName' | 'timezone'>) => Promise<void>;
  /** Logs this device out and removes this account's data from the device. */
  logout: () => Promise<void>;
  /** Call after `DELETE /me` succeeded: removes everything from the device. */
  accountDeleted: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>');
  return auth;
}

/** The signed-in account. Only for screens behind <RequireAuth>. */
export function useCurrentAccount(): RememberedAccount {
  const { state } = useAuth();
  if (state.status !== 'authenticated') throw new Error('No signed-in account');
  return state.user;
}
