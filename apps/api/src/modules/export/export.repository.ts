import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  type ExportFile,
  type ExportSettings,
  type Habit,
  type ImportCounts,
  type ImportMode,
  localDateToUtcMidnight,
} from '@habit/shared';
import type {
  HabitEntry as HabitEntryRow,
  Habit as HabitRow,
  Identity as IdentityRow,
  Settings as SettingsRow,
  User as UserRow,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toHabitColumns } from '../habits/habits.mapper.js';

export interface AccountSnapshot {
  user: UserRow;
  settings: SettingsRow | null;
  identities: IdentityRow[];
  habits: HabitRow[];
  entries: HabitEntryRow[];
}

export interface ImportOutcome {
  imported: ImportCounts;
  skipped: ImportCounts;
}

/** A big import can take a while: well over Prisma's 5 s default for a transaction. */
const IMPORT_TIMEOUT_MS = 60_000;

/**
 * Reads and restores all of one user's data (docs/06-api-and-sync.md §2.8). Every query is scoped
 * by `userId`; the only cross-user query asks which of the file's ids are already taken, so that
 * an import never touches (or reveals) another account's records.
 */
@Injectable()
export class ExportRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything the user owns, read in one transaction so the export is consistent. */
  async snapshot(userId: string): Promise<AccountSnapshot | null> {
    const [user, settings, identities, habits, entries] = await this.prisma.$transaction([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.settings.findUnique({ where: { userId } }),
      this.prisma.identity.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.habit.findMany({
        where: { userId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.habitEntry.findMany({
        where: { userId },
        orderBy: [{ date: 'asc' }, { habitId: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return user && { user, settings, identities, habits, entries };
  }

  /**
   * Restores an export (already validated) in ONE transaction: either all of it lands, or none.
   * - `replace` first deletes the user's identities, habits and check-ins, and restores the
   *   file's preferences.
   * - `merge` skips records the user already has (same id, or a check-in for that habit and day).
   * Ids that belong to ANOTHER account (e.g. a file imported into a second account) get new ones,
   * and every reference follows them.
   */
  importData(userId: string, file: ExportFile, mode: ImportMode): Promise<ImportOutcome> {
    return this.prisma.$transaction(
      async (tx) => {
        if (mode === 'replace') {
          await tx.habitEntry.deleteMany({ where: { userId } });
          await tx.habit.deleteMany({ where: { userId } });
          await tx.identity.deleteMany({ where: { userId } });
        }

        /** Splits ids into the user's own (kept / skipped) and other accounts' (given new ids). */
        const claim = (owners: { id: string; userId: string }[]) => {
          const own = new Set<string>();
          const ids = new Map<string, string>();
          for (const owner of owners) {
            if (owner.userId === userId) own.add(owner.id);
            else ids.set(owner.id, randomUUID());
          }
          return { own, newId: (id: string) => ids.get(id) ?? id };
        };
        const ownersOf = { select: { id: true, userId: true } } as const;
        const identities = claim(
          await tx.identity.findMany({
            where: { id: { in: file.identities.map((i) => i.id) } },
            ...ownersOf,
          }),
        );
        const habits = claim(
          await tx.habit.findMany({
            where: { id: { in: file.habits.map((h) => h.id) } },
            ...ownersOf,
          }),
        );
        const entries = claim(
          await tx.habitEntry.findMany({
            where: { id: { in: file.entries.map((e) => e.id) } },
            ...ownersOf,
          }),
        );
        const fileHabitIds = new Set(file.habits.map((habit) => habit.id));

        const newIdentities = file.identities.filter(
          (identity) => !identities.own.has(identity.id),
        );
        await tx.identity.createMany({
          data: newIdentities.map((identity) => ({
            id: identities.newId(identity.id),
            userId,
            statement: identity.statement,
            why: identity.why,
            goal: identity.goal,
            status: identity.status,
            version: identity.version,
            createdAt: identity.createdAt,
            updatedAt: identity.updatedAt,
          })),
        });

        const newHabits = file.habits.filter((habit) => !habits.own.has(habit.id));
        await tx.habit.createMany({
          data: newHabits.map((habit) => ({
            ...toHabitColumns(relinked(habit, identities.newId, habits.newId, fileHabitIds)),
            id: habits.newId(habit.id),
            userId,
            version: habit.version,
            createdAt: habit.createdAt,
            updatedAt: habit.updatedAt,
          })),
        });

        // Days the user already logged (merge keeps them as they are).
        const loggedDays = new Set(
          (
            await tx.habitEntry.findMany({
              where: { userId, habitId: { in: file.habits.map((h) => habits.newId(h.id)) } },
              select: { habitId: true, date: true },
            })
          ).map((row) => `${row.habitId} ${row.date.toISOString().slice(0, 10)}`),
        );
        const newEntries = file.entries.filter(
          (entry) =>
            !entries.own.has(entry.id) &&
            !loggedDays.has(`${habits.newId(entry.habitId)} ${entry.date}`),
        );
        await tx.habitEntry.createMany({
          data: newEntries.map((entry) => ({
            id: entries.newId(entry.id),
            userId,
            habitId: habits.newId(entry.habitId),
            date: localDateToUtcMidnight(entry.date),
            status: entry.status,
            value: entry.value,
            note: entry.note,
            skipReason: entry.skipReason,
            version: entry.version,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
          })),
        });

        if (mode === 'replace' && file.settings) await restoreSettings(tx, userId, file.settings);

        return {
          imported: {
            identities: newIdentities.length,
            habits: newHabits.length,
            entries: newEntries.length,
          },
          skipped: {
            identities: file.identities.length - newIdentities.length,
            habits: file.habits.length - newHabits.length,
            entries: file.entries.length - newEntries.length,
          },
        };
      },
      { timeout: IMPORT_TIMEOUT_MS, maxWait: 10_000 },
    );
  }
}

type Transaction = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

function restoreSettings(tx: Transaction, userId: string, settings: ExportSettings) {
  return tx.settings.upsert({
    where: { userId },
    create: { userId, ...settings },
    update: settings,
  });
}

/**
 * The habit with its references moved to their new ids. A stacked-after habit that isn't in the
 * file is unlinked (the anchor text stays, so the cue still reads well).
 */
function relinked(
  habit: Habit,
  identityId: (id: string) => string,
  habitId: (id: string) => string,
  fileHabitIds: ReadonlySet<string>,
): Habit {
  const stack = habit.design.obvious.habitStack;
  const after = stack?.afterHabitId;
  return {
    ...habit,
    identityId: habit.identityId === null ? null : identityId(habit.identityId),
    design: stack
      ? {
          ...habit.design,
          obvious: {
            ...habit.design.obvious,
            habitStack: {
              anchor: stack.anchor,
              ...(after !== undefined &&
                fileHabitIds.has(after) && { afterHabitId: habitId(after) }),
            },
          },
        }
      : habit.design,
  };
}
