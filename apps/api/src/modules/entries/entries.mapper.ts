import {
  type EntryInput,
  EntryStatusSchema,
  type HabitEntry,
  utcMidnightToLocalDate,
} from '@habit/shared';
import type { HabitEntry as HabitEntryRow } from '../../generated/prisma/client.js';

/** The API view of a check-in. Explicit fields only (no `userId`). */
export function toEntryResponse(row: HabitEntryRow): HabitEntry {
  return {
    id: row.id,
    habitId: row.habitId,
    date: utcMidnightToLocalDate(row.date),
    // A CHECK constraint keeps it in range (see the Phase 3 migration).
    status: EntryStatusSchema.parse(row.status),
    value: row.value,
    note: row.note,
    skipReason: row.skipReason,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The content columns of a check-in (a PUT replaces all of them). */
export function toEntryColumns(input: EntryInput) {
  return {
    status: input.status,
    value: input.value,
    note: input.note,
    skipReason: input.skipReason,
  };
}

/** True if the stored check-in already says exactly this (a retry): nothing to write. */
export function sameCheckIn(row: HabitEntryRow, input: EntryInput): boolean {
  const columns = toEntryColumns(input);
  return (
    row.status === columns.status &&
    row.value === columns.value &&
    row.note === columns.note &&
    row.skipReason === columns.skipReason
  );
}
