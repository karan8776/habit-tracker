import { describe, expect, it } from 'vitest';
import {
  ChangePasswordRequestSchema,
  EmailSchema,
  NewPasswordSchema,
  UpdateProfileRequestSchema,
  UpdateSettingsRequestSchema,
} from './account.js';
import { LoginRequestSchema, RegisterRequestSchema } from './auth.js';

const issues = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));

describe('EmailSchema', () => {
  it('trims and accepts normal addresses', () => {
    expect(EmailSchema.parse('  Karan@Example.com ')).toBe('Karan@Example.com');
  });

  it.each(['', 'nope', 'a@', '@b.com', `${'x'.repeat(250)}@b.com`])('rejects %j', (value) => {
    expect(EmailSchema.safeParse(value).success).toBe(false);
  });
});

describe('NewPasswordSchema', () => {
  it('needs at least 10 characters', () => {
    expect(NewPasswordSchema.safeParse('123456789').success).toBe(false);
    expect(NewPasswordSchema.safeParse('1234567890').success).toBe(true);
  });

  it('caps the length so hashing stays fast', () => {
    expect(NewPasswordSchema.safeParse('x'.repeat(257)).success).toBe(false);
  });
});

describe('RegisterRequestSchema', () => {
  const valid = { email: 'a@b.com', password: 'correct horse battery' };

  it('accepts the minimum body', () => {
    expect(RegisterRequestSchema.parse(valid)).toEqual(valid);
  });

  it('keeps a valid time zone and drops an unknown one instead of failing sign-up', () => {
    expect(RegisterRequestSchema.parse({ ...valid, timezone: 'Asia/Kolkata' }).timezone).toBe(
      'Asia/Kolkata',
    );
    expect(
      RegisterRequestSchema.parse({ ...valid, timezone: 'Mars/Olympus' }).timezone,
    ).toBeUndefined();
  });

  it('explains what is wrong', () => {
    expect(issues(RegisterRequestSchema.safeParse({ email: 'x', password: 'short' }))).toEqual([
      { path: 'email', message: 'Enter a valid email address' },
      { path: 'password', message: 'Use at least 10 characters' },
    ]);
  });
});

describe('LoginRequestSchema', () => {
  it('does not apply the new-password rules (old accounts and generic errors)', () => {
    expect(LoginRequestSchema.safeParse({ email: 'a@b.com', password: 'short' }).success).toBe(
      true,
    );
    expect(LoginRequestSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });
});

describe('UpdateProfileRequestSchema', () => {
  it('accepts a name change, and null to clear it', () => {
    expect(UpdateProfileRequestSchema.parse({ name: '  Karan ' })).toEqual({ name: 'Karan' });
    expect(UpdateProfileRequestSchema.parse({ name: null })).toEqual({ name: null });
  });

  it('requires the current password to change the email', () => {
    expect(issues(UpdateProfileRequestSchema.safeParse({ email: 'new@b.com' }))).toEqual([
      { path: 'currentPassword', message: 'Enter your current password to change your email' },
    ]);
    expect(
      UpdateProfileRequestSchema.safeParse({ email: 'new@b.com', currentPassword: 'pw' }).success,
    ).toBe(true);
  });

  it('rejects an empty update', () => {
    expect(UpdateProfileRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('ChangePasswordRequestSchema', () => {
  it('applies the new-password rules to the new password only', () => {
    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: 'long enough!' })
        .success,
    ).toBe(true);
    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: 'short' })
        .success,
    ).toBe(false);
  });
});

describe('UpdateSettingsRequestSchema', () => {
  it('accepts any subset of the preferences', () => {
    expect(UpdateSettingsRequestSchema.parse({ theme: 'dark' })).toEqual({ theme: 'dark' });
    expect(
      UpdateSettingsRequestSchema.parse({
        weekStartsOn: 0,
        reviewDay: 6,
        timezone: 'Europe/London',
        onboardingDone: true,
      }),
    ).toMatchObject({ weekStartsOn: 0, reviewDay: 6 });
  });

  it.each([
    [{ weekStartsOn: 2 }, 'weekStartsOn'],
    [{ reviewDay: 7 }, 'reviewDay'],
    [{ timezone: 'Not/AZone' }, 'timezone'],
    [{ theme: 'blue' }, 'theme'],
  ])('rejects %j', (body, path) => {
    expect(issues(UpdateSettingsRequestSchema.safeParse(body))?.[0]?.path).toBe(path);
  });

  it('rejects an empty update and ignores server-managed fields', () => {
    expect(UpdateSettingsRequestSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateSettingsRequestSchema.safeParse({ updatedAt: '2026-01-01T00:00:00Z' }).success,
    ).toBe(false);
  });
});
