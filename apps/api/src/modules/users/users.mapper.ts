import { type Settings, ThemeSchema, type User, type Weekday } from '@habit/shared';
import type { Settings as SettingsRow, User as UserRow } from '../../generated/prisma/client.js';

/** The public view of a user. Explicit fields only, so the password hash can never leak. */
export function toUserResponse(user: UserRow): User {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toSettingsResponse(settings: SettingsRow): Settings {
  return {
    weekStartsOn: settings.weekStartsOn === 0 ? 0 : 1,
    // CHECK constraints keep these in range (see the Phase 1 migration).
    reviewDay: settings.reviewDay as Weekday,
    timezone: settings.timezone,
    theme: ThemeSchema.catch('system').parse(settings.theme),
    onboardingDone: settings.onboardingDone,
    updatedAt: settings.updatedAt.toISOString(),
  };
}
