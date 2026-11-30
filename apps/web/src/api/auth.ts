import {
  type AuthResponse,
  AuthResponseSchema,
  describeUserAgent,
  type ForgotPasswordRequest,
  type LoginRequest,
  type RegisterRequest,
  type ResetPasswordRequest,
} from '@habit/shared';
import { apiRequest, NoContentSchema } from './client';

/** "Chrome on Android": shown in Settings → Devices so the user can tell devices apart. */
export const thisDeviceName = () => describeUserAgent(navigator.userAgent);

/** The device's IANA time zone, e.g. "Asia/Kolkata". */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function login(input: LoginRequest): Promise<AuthResponse> {
  return apiRequest('/auth/login', AuthResponseSchema, {
    method: 'POST',
    auth: false,
    json: { deviceName: thisDeviceName(), ...input },
  });
}

export function register(input: RegisterRequest): Promise<AuthResponse> {
  return apiRequest('/auth/register', AuthResponseSchema, {
    method: 'POST',
    auth: false,
    json: { deviceName: thisDeviceName(), timezone: deviceTimeZone(), ...input },
  });
}

/** Ends this device's session on the server (uses the refresh cookie). */
export async function logout(): Promise<void> {
  await apiRequest('/auth/logout', NoContentSchema, { method: 'POST', auth: false });
}

/** Emails a reset link. Always succeeds for a well-formed address (the API never says who has an account). */
export async function forgotPassword(input: ForgotPasswordRequest): Promise<void> {
  await apiRequest('/auth/password/forgot', NoContentSchema, {
    method: 'POST',
    auth: false,
    json: input,
  });
}

/** Sets a new password with the token from the email link. Signs out every device. */
export async function resetPassword(input: ResetPasswordRequest): Promise<void> {
  await apiRequest('/auth/password/reset', NoContentSchema, {
    method: 'POST',
    auth: false,
    json: input,
  });
}
