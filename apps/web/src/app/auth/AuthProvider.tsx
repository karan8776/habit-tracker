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

/**
 * The state the app opens in. A device that was signed in opens straight away with the remembered
 * account and its cached data, like a native app: it never waits for the network, which can take a
 * minute when the API has to wake up (docs/07-deployment.md) or never answer on a bad connection.
 * The session is checked in the background (`checkSession`). Only a device with no account waits.
 */
function initialState(): AuthState {
  const remembered = rememberedAccount();
  return remembered ? { status: 'authenticated', user: remembered } : { status: 'loading' };
}

/** Checks for a session with the refresh cookie (docs/06-api-and-sync.md §4). */
async function checkSession(): Promise<AuthState> {
  const remembered = rememberedAccount();
  try {
    const { user } = await refreshSession();
    return { status: 'authenticated', user };
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return { status: 'unauthenticated', ...(remembered && { reason: 'ended' }) };
    }
    // No connection (or the API is down): keep using the last synced data, if we have some.
    // Requests refresh the token themselves once the connection is back.
    if (remembered) return { status: 'authenticated', user: remembered, offline: true };
    return { status: 'unauthenticated', reason: 'offline' };
  }
}

export function AuthProvider({ outbox, clearLocalData, children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>(initialState);

  useEffect(() => {
    let active = true;
    const opened = rememberedAccount();
    void checkSession().then(async (checked) => {
      if (!active) return;
      if (checked.status === 'authenticated' && opened && checked.user.id !== opened.id) {
        // The cookie belongs to another account than the data the app opened with: drop that data.
        await clearLocalData();
        await outbox.keepOnlyUser(checked.user.id);
        if (!active) return;
      }
      setState((current) =>
        // Logged in, out or signed out meanwhile: that is newer than this check.
        current.status === 'loading' ||
        (current.status === 'authenticated' && current.user.id === opened?.id)
          ? checked
          : current,
      );
    });
    return () => {
      active = false;
    };
  }, [clearLocalData, outbox]);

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
