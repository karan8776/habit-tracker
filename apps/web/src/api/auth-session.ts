import { type AuthResponse, AuthResponseSchema, type User, UserSchema } from '@habit/shared';
import { withLock } from '../lib/locks';
import { safeLocalStorage } from '../lib/storage';
import { AuthRequiredError, parseResponse, sendRequest } from './http';

/**
 * This device's session (docs/06-api-and-sync.md §4).
 *
 * - The **access token** is kept in memory only (never in storage), and refreshed when missing,
 *   about to expire, or rejected with 401.
 * - The **refresh token** is an httpOnly cookie this code never sees. `POST /auth/refresh` rotates it.
 * - The **account** (id, email, name) is remembered in localStorage, so the app can open offline
 *   with the cached data, and knows whose queued changes it holds.
 */

/** Refresh a little before the token expires, so a request never races its expiry. */
const EXPIRY_MARGIN_MS = 30_000;
const ACCOUNT_KEY = 'habit-tracker:account';
const REFRESH_LOCK = 'habit-tracker:auth-refresh';

let accessToken: string | null = null;
let expiresAt = 0;
let refreshing: Promise<AuthResponse> | null = null;
const endedListeners = new Set<() => void>();

/** Stores the tokens and account from a login, sign-up or refresh response. */
export function startSession(auth: AuthResponse): void {
  accessToken = auth.accessToken;
  expiresAt = Date.now() + auth.expiresIn * 1000;
  rememberAccount(auth.user);
}

/** Forgets the access token (the account stays remembered, see `forgetAccount`). */
export function clearSession(): void {
  accessToken = null;
  expiresAt = 0;
}

/** The server ended this device's session: forget the token and tell the app (→ Log in). */
export function endSession(): void {
  clearSession();
  for (const listener of endedListeners) listener();
}

/** Called when the server ends the session (signed out on another device, expired, …). */
export function onSessionEnded(listener: () => void): () => void {
  endedListeners.add(listener);
  return () => endedListeners.delete(listener);
}

/** A usable access token, or null if there is none or it is about to expire. */
export function currentAccessToken(): string | null {
  return accessToken && Date.now() < expiresAt - EXPIRY_MARGIN_MS ? accessToken : null;
}

/**
 * Gets a new access token with the refresh cookie. Concurrent callers share one request, and
 * tabs take turns (the cookie rotates, so two tabs must not use the same one at once).
 *
 * @throws AuthRequiredError when the session is over (and notifies `onSessionEnded` listeners)
 * @throws NetworkError when offline; the session is kept
 */
export function refreshSession(): Promise<AuthResponse> {
  refreshing ??= withLock(REFRESH_LOCK, requestRefresh).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function requestRefresh(): Promise<AuthResponse> {
  const response = await sendRequest('/auth/refresh', { method: 'POST' });
  if (response.status === 401) {
    endSession();
    throw new AuthRequiredError();
  }
  const auth = await parseResponse(response, AuthResponseSchema);
  startSession(auth);
  return auth;
}

/* ---------- The remembered account ---------- */

export type RememberedAccount = Pick<User, 'id' | 'email' | 'name'>;

const RememberedAccountSchema = UserSchema.pick({ id: true, email: true, name: true });

export function rememberAccount({ id, email, name }: RememberedAccount): void {
  safeLocalStorage.set(ACCOUNT_KEY, JSON.stringify({ id, email, name }));
}

export function rememberedAccount(): RememberedAccount | null {
  try {
    const parsed = RememberedAccountSchema.safeParse(
      JSON.parse(safeLocalStorage.get(ACCOUNT_KEY) ?? 'null'),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function forgetAccount(): void {
  safeLocalStorage.remove(ACCOUNT_KEY);
}
