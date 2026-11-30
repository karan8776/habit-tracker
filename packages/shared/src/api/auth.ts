import { z } from 'zod';
import { TimeZoneSchema } from '../dates.js';
import {
  CurrentPasswordSchema,
  DisplayNameSchema,
  EmailSchema,
  NewPasswordSchema,
  UserSchema,
} from './account.js';

/** Shown in the Devices list, e.g. "Chrome on Android". Filled in from the user agent if missing. */
export const DeviceNameSchema = z.string().trim().min(1).max(100);

/* ---------- POST /auth/register · /auth/login ---------- */

export const RegisterRequestSchema = z.object({
  email: EmailSchema,
  password: NewPasswordSchema,
  name: DisplayNameSchema.optional(),
  deviceName: DeviceNameSchema.optional(),
  /**
   * The device's IANA time zone, stored in the new account's settings.
   * A zone the server doesn't recognise is ignored (UTC is used) rather than blocking sign-up.
   */
  timezone: TimeZoneSchema.optional().catch(undefined),
});

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: EmailSchema,
  password: CurrentPasswordSchema,
  deviceName: DeviceNameSchema.optional(),
});

export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/**
 * Returned by register, login and refresh. The refresh token is NOT in the body:
 * it is set as an httpOnly cookie that only `/api/v1/auth/*` receives.
 */
export const AuthResponseSchema = z.object({
  /** Short-lived JWT. Keep it in memory only and send it as `Authorization: Bearer …`. */
  accessToken: z.string().min(1),
  /** Seconds until the access token expires. Relative, so device clock skew doesn't matter. */
  expiresIn: z.number().int().positive(),
  user: UserSchema,
});

export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/* ---------- Password reset: POST /auth/password/forgot · /auth/password/reset ---------- */

/** Always answered with `204`, whether or not the email has an account (nothing to enumerate). */
export const ForgotPasswordRequestSchema = z.object({ email: EmailSchema });

export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

/** The token comes from the link in the email. Resetting signs out every device. */
export const ResetPasswordRequestSchema = z.object({
  token: z.string().trim().min(1, 'This link is incomplete').max(200),
  newPassword: NewPasswordSchema,
});

export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

/* ---------- Devices: GET/DELETE /auth/sessions ---------- */

/** One logged-in device. */
export const SessionSchema = z.object({
  id: z.uuid(),
  deviceName: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  /** True for the session making this request ("This device"). */
  current: z.boolean(),
});

export type Session = z.infer<typeof SessionSchema>;

/** Lists use an `items` envelope, so pagination fields can be added later without breaking clients. */
export const SessionListResponseSchema = z.object({
  items: z.array(SessionSchema),
});

export type SessionListResponse = z.infer<typeof SessionListResponseSchema>;

export const SessionIdParamsSchema = z.object({ id: z.uuid({ error: 'Unknown session' }) });
