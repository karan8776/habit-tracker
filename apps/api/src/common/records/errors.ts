import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  addDays,
  compareLocalDates,
  ErrorCode,
  type LocalDate,
  type RuleIssue,
  toLocalDate,
} from '@habit/shared';

/**
 * 404 for a record that doesn't exist OR belongs to someone else: the API never reveals that
 * another user's record exists (docs/06-api-and-sync.md §1).
 */
export const recordNotFound = (what: string) =>
  new NotFoundException({ code: ErrorCode.NotFound, message: `${what} not found.` });

/** 409: the client edited an older version. `current` lets it show "use latest / keep mine". */
export const versionConflict = (what: string, current: unknown) =>
  new ConflictException({
    code: ErrorCode.VersionConflict,
    message: `This ${what} was changed on another device.`,
    current,
  });

/** 409: "archive wins" (docs/06-api-and-sync.md §5). The record must be restored first. */
export const archivedConflict = (what: string, current: unknown) =>
  new ConflictException({
    code: ErrorCode.Archived,
    message: `This ${what} is archived. Restore it to make changes.`,
    current,
  });

/** 400 VALIDATION_FAILED for rules checked outside a Zod schema (they need the database). */
export const ruleViolation = (issues: readonly RuleIssue[]) =>
  new BadRequestException({
    code: ErrorCode.ValidationFailed,
    message: issues[0]?.message ?? 'Request validation failed',
    details: issues.map((issue) => ({ path: issue.path.join('.'), issue: issue.message })),
  });

/**
 * `today` comes from the device (the server never guesses the user's day). It may be in the past,
 * because a change can wait offline for days, but it can't be later than the latest calendar day
 * anywhere on Earth right now (UTC+14).
 */
export function assertPlausibleToday(today: LocalDate, now = new Date()): void {
  assertNotInFuture(today, { path: ['today'], message: 'today can’t be in the future' }, now);
}

/** The latest calendar day anywhere on Earth right now (UTC+14). */
export const latestToday = (now = new Date()): LocalDate => addDays(toLocalDate(now, 'UTC'), 1);

/**
 * A day sent by a device (`today`, or a check-in's date) can't be later than the latest calendar
 * day anywhere on Earth: the server doesn't know the device's time zone, only that bound.
 */
export function assertNotInFuture(date: LocalDate, issue: RuleIssue, now = new Date()): void {
  if (compareLocalDates(date, latestToday(now)) > 0) throw ruleViolation([issue]);
}
