import {
  type Habit,
  HabitSchema,
  localDateToUtcMidnight,
  utcMidnightToLocalDate,
} from '@habit/shared';
import type { Habit as HabitRow, Prisma } from '../../generated/prisma/client.js';

/**
 * The API view of a habit. The JSONB columns are parsed with the shared schemas, so a malformed
 * value can never reach a client (it fails loudly here instead).
 */
export function toHabitResponse(row: HabitRow): Habit {
  return HabitSchema.parse({
    id: row.id,
    identityId: row.identityId,
    kind: row.kind,
    name: row.name,
    icon: row.icon,
    color: row.color,
    fullVersion: row.fullVersion,
    design: row.design,
    schedule: row.schedule,
    scheduleHistory: row.scheduleHistory,
    measure: row.measure,
    level: row.level,
    levelHistory: row.levelHistory,
    startDate: utcMidnightToLocalDate(row.startDate),
    status: row.status,
    pausePeriods: row.pausePeriods,
    sortOrder: row.sortOrder,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

/** Plain JSON for a JSONB column (drops `undefined` keys, which JSON can't hold). */
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

/** The columns a create or update writes. Server-managed ones (version, timestamps) are left out. */
export function toHabitColumns(habit: Habit) {
  return {
    identityId: habit.identityId,
    kind: habit.kind,
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    fullVersion: habit.fullVersion,
    design: json(habit.design),
    schedule: json(habit.schedule),
    scheduleHistory: json(habit.scheduleHistory),
    measure: json(habit.measure),
    level: habit.level,
    levelHistory: json(habit.levelHistory),
    startDate: localDateToUtcMidnight(habit.startDate),
    status: habit.status,
    pausePeriods: json(habit.pausePeriods),
    sortOrder: habit.sortOrder,
  };
}
