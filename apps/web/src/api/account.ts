import {
  type ChangePasswordRequest,
  type Session,
  type Settings,
  SessionListResponseSchema,
  SettingsSchema,
  type UpdateProfileRequest,
  type UpdateSettingsRequest,
  type User,
  UserSchema,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { rememberAccount } from './auth-session';
import { apiRequest, NoContentSchema } from './client';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { useSync } from './sync/sync-context';
import { OutboxKind } from './sync/operations';

/* ---------- Profile ---------- */

/**
 * The signed-in user's profile. With `fetch: false` it only reads what is cached (Settings loads
 * and updates it), so a screen can show the name without a request of its own.
 */
export function useProfile({ fetch = true }: { fetch?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: ({ signal }) => apiRequest('/me', UserSchema, { signal }),
    enabled: fetch,
  });
}

/** Online only: changing the email needs the password checked by the server. */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: UpdateProfileRequest) =>
      apiRequest('/me', UserSchema, { method: 'PATCH', json: changes }),
    onSuccess: (user: User) => {
      queryClient.setQueryData(queryKeys.me, user);
      rememberAccount(user);
    },
  });
}

/** Online only. Every other device is signed out by the server. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangePasswordRequest) =>
      apiRequest('/auth/password/change', NoContentSchema, { method: 'POST', json: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  });
}

/** Online only. On success, call `useAuth().accountDeleted()`. */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: (password: string) =>
      apiRequest('/me', NoContentSchema, { method: 'DELETE', json: { password } }),
  });
}

/* ---------- Settings (synced preferences) ---------- */

export function useSettings() {
  const sync = useSync();
  // The settings come with every pull; fetched on their own only if a pull had none.
  return useQuery(
    sync.query<Settings>(queryKeys.settings, () => apiRequest('/me/settings', SettingsSchema)),
  );
}

/**
 * Changes preferences through the outbox: shown at once, works offline, synced to every device.
 * Send only the changed fields.
 */
export function useUpdateSettings(): (changes: UpdateSettingsRequest) => Promise<void> {
  const outbox = useOutbox();
  return useCallback(
    (changes: UpdateSettingsRequest) => outbox.enqueue(OutboxKind.UpdateSettings, changes),
    [outbox],
  );
}

/* ---------- Devices ---------- */

export function useSessions() {
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: ({ signal }) => apiRequest('/auth/sessions', SessionListResponseSchema, { signal }),
    select: (response): Session[] => response.items,
  });
}

export function useSignOutDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiRequest(`/auth/sessions/${encodeURIComponent(sessionId)}`, NoContentSchema, {
        method: 'DELETE',
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  });
}

export function useSignOutOtherDevices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest('/auth/sessions', NoContentSchema, { method: 'DELETE' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  });
}
