import {
  type AuthResponse,
  AuthResponseSchema,
  describeUserAgent,
  type LoginRequest,
  type RegisterRequest,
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
