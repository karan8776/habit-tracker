import { z } from 'zod';
import { TimeZoneSchema, WeekdaySchema } from '../dates.js';

/* ---------- Field rules (shared by the API and the web forms) ---------- */

/** Minimum password length (docs/04-ux-and-navigation.md §2.0). */
export const PASSWORD_MIN_LENGTH = 10;
/** Upper bound so a huge password can't be used to make hashing slow. */
export const PASSWORD_MAX_LENGTH = 256;

export const EmailSchema = z
  .string({ error: 'Email is required' })
  .trim()
  .max(254, 'Email is too long')
  .pipe(z.email({ error: 'Enter a valid email address' }));

/** A new password (sign-up, password change). Login only checks it isn't empty. */
export const NewPasswordSchema = z
  .string({ error: 'Password is required' })
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, 'Password is too long');

/** An existing password typed to log in or confirm an action. */
export const CurrentPasswordSchema = z
  .string({ error: 'Password is required' })
  .min(1, 'Password is required')
  .max(PASSWORD_MAX_LENGTH, 'Password is too long');

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Name cannot be empty')
  .max(80, 'Name is too long (80 characters at most)');

/* ---------- User profile: GET/PATCH /me ---------- */

/** The signed-in user as the API returns it. The password hash is never sent. */
export const UserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export type User = z.infer<typeof UserSchema>;

/**
 * `PATCH /me`: send only the fields that change. `name: null` clears the name.
 * Changing the email needs the current password, so a stolen access token can't take over the account.
 */
export const UpdateProfileRequestSchema = z
  .object({
    name: DisplayNameSchema.nullable().optional(),
    email: EmailSchema.optional(),
    currentPassword: CurrentPasswordSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.email !== undefined, {
    message: 'Nothing to update',
  })
  .refine((body) => body.email === undefined || body.currentPassword !== undefined, {
    message: 'Enter your current password to change your email',
    path: ['currentPassword'],
  });

export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

/** `POST /me/password`. Signs out every other device. */
export const ChangePasswordRequestSchema = z.object({
  currentPassword: CurrentPasswordSchema,
  newPassword: NewPasswordSchema,
});

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** `DELETE /me`: deletes the account and all of its data. Confirmed with the password. */
export const DeleteAccountRequestSchema = z.object({
  password: CurrentPasswordSchema,
});

export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequestSchema>;

/* ---------- Settings: GET/PATCH /me/settings (docs/03-data-model.md §3.7) ---------- */

export const THEMES = ['system', 'light', 'dark'] as const;
export const ThemeSchema = z.enum(THEMES);
export type Theme = z.infer<typeof ThemeSchema>;

/** 0 = Sunday, 1 = Monday. */
export const WeekStartSchema = z.union([z.literal(0), z.literal(1)], {
  error: 'Weeks start on Sunday (0) or Monday (1)',
});
export type WeekStart = z.infer<typeof WeekStartSchema>;

export const DEFAULT_SETTINGS = {
  weekStartsOn: 1,
  reviewDay: 0,
  timezone: 'UTC',
  theme: 'system',
  onboardingDone: false,
} as const satisfies Omit<Settings, 'updatedAt'>;

/** One per user, synced to every device. */
export const SettingsSchema = z.object({
  weekStartsOn: WeekStartSchema,
  reviewDay: WeekdaySchema,
  timezone: TimeZoneSchema,
  theme: ThemeSchema,
  onboardingDone: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export type Settings = z.infer<typeof SettingsSchema>;

/**
 * `PATCH /me/settings`: only the changed fields. Each field is last-write-wins,
 * so two devices changing different preferences never overwrite each other.
 */
export const UpdateSettingsRequestSchema = SettingsSchema.omit({ updatedAt: true })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update' });

export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;
