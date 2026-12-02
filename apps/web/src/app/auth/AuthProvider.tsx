import { keepDataOnDevice } from '../../lib/persistent-storage';
import { useSyncDriver } from '../../api/sync/sync-context';
import { forgetPushSubscription } from '../../lib/push';
import type { AuthResponse } from '@habit/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import * as authApi from '../../api/auth';
import {
  clearSession,
  forgetAccount,
  onSessionEnded,
  refreshSession,
  rememberedAccount,
  startSession,
} from '../../api/auth-session';
import { AuthRequiredError } from '../../api/client';
import { queryKeys } from '../../api/query-keys';
import type { Outbox } from '../../api/sync/outbox';
import { AuthContext, type AuthContextValue, type AuthState } from './auth-context';

interface AuthProviderProps {
  outbox: Outbox;
  /** Removes the cached data and queued changes from the device. */
  clearLocalData: () => Promise<void>;
  children: ReactNode;
}

/** Checks for a session at start-up, using the refresh cookie (docs/06-api-and-sync.md §4). */
async function restoreSession(): Promise<AuthState> {
  const remembered = rememberedAccount();
  try {
    const { user } = await refreshSession();
    return { status: 'authenticated', user };
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return { status: 'unauthenticated', ...(remembered && { reason: 'ended' }) };
    }
    // No connection (or the API is down): open with the last synced data, if we have some.
    if (remembered) return { status: 'authenticated', user: remembered, offline: true };
    return { status: 'unauthenticated', reason: 'offline' };
  }
}

export function AuthProvider({ outbox, clearLocalData, children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    void restoreSession().then((restored) => {
      if (active) setState(restored);
    });
    return () => {
      active = false;
    };
  }, []);

  // The server ended the session (signed out on another device, …): show Log in.
  // Queued changes and cached data are kept, and sent once this account logs in again.
  useEffect(
    () =>
      onSessionEnded(() =>
        setState((current) =>
          current.status === 'authenticated'
            ? { status: 'unauthenticated', reason: 'ended' }
            : current,
        ),
      ),
    [],
  );

  const userId = state.status === 'authenticated' ? state.user.id : null;
  useEffect(() => outbox.setUser(userId), [outbox, userId]);
  // Signed in: pull the changes from the other devices, now and while the app is open.
  useSyncDriver(userId !== null);
  // Signed in: ask the browser to keep the cached data and the queued changes on the device.
  useEffect(() => {
    if (userId) void keepDataOnDevice();
  }, [userId]);

  const signedIn = useCallback(
    async (auth: AuthResponse) => {
      const previous = rememberedAccount();
      if (previous && previous.id !== auth.user.id) {
        // Another account used this device before: none of its data may show or be sent.
        await clearLocalData();
      }
      await outbox.keepOnlyUser(auth.user.id);
      startSession(auth);
      queryClient.setQueryData(queryKeys.me, auth.user);
      setState({ status: 'authenticated', user: auth.user });
    },
    [clearLocalData, outbox, queryClient],
  );

  const signedOut = useCallback(
    async (reason: 'logged-out' | 'deleted') => {
      clearSession();
      forgetAccount();
      setState({ status: 'unauthenticated', reason });
      await clearLocalData();
    },
    [clearLocalData],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login: async (input) => signedIn(await authApi.login(input)),
      register: async (input) => signedIn(await authApi.register(input)),
      logout: async () => {
        // Fire and forget: this browser must not keep getting this account's reminders.
        void forgetPushSubscription();
        // Best effort: even offline, this device forgets the account.
        await authApi
          .logout()
          .catch((error: unknown) => console.warn('Logout request failed', error));
        await signedOut('logged-out');
      },
      accountDeleted: () => signedOut('deleted'),
    }),
    [signedIn, signedOut, state],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
