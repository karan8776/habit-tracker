import { Injectable } from '@nestjs/common';
import { type EntryInput, type LocalDate, localDateToUtcMidnight } from '@habit/shared';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import type { HabitEntry as HabitEntryRow } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toEntryColumns } from './entries.mapper.js';

export interface EntryRange {
  from: LocalDate;
  /** Inclusive. No upper bound when left out. */
  to?: LocalDate;
  habitId?: string;
}

/** The `habit_entries` table. Every query is scoped by `userId`. */
@Injectable()
export class EntriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Oldest day first. */
  list(userId: string, { from, to, habitId }: EntryRange): Promise<HabitEntryRow[]> {
    return this.prisma.habitEntry.findMany({
      where: {
        userId,
        ...(habitId && { habitId }),
        date: {
          gte: localDateToUtcMidnight(from),
          ...(to && { lte: localDateToUtcMidnight(to) }),
        },
      },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  find(userId: string, habitId: string, date: LocalDate): Promise<HabitEntryRow | null> {
    return this.prisma.habitEntry.findFirst({
      where: { userId, habitId, date: localDateToUtcMidnight(date) },
    });
  }

  /**
   * Writes the day's check-in: creates it, or replaces its content and bumps the version. The
   * caller has checked that the habit is the user's. Two devices writing the same day at the same
   * moment both land on one row (the unique index), and the later write wins.
   */
  async upsert(
    userId: string,
    habitId: string,
    date: LocalDate,
    input: EntryInput,
  ): Promise<HabitEntryRow> {
    const columns = toEntryColumns(input);
    const day = localDateToUtcMidnight(date);
    const write = () =>
      this.prisma.habitEntry.upsert({
        where: { habitId_date: { habitId, date: day }, userId },
        create: { userId, habitId, date: day, ...columns },
        update: { ...columns, version: { increment: 1 } },
      });
    try {
      return await write();
    } catch (error) {
      // Another request created the row between the upsert's read and its insert: update it.
      if (!isUniqueViolation(error)) throw error;
      return write();
    }
  }

  /** Removes the day's check-in, if there is one. */
  async delete(userId: string, habitId: string, date: LocalDate): Promise<void> {
    await this.prisma.habitEntry.deleteMany({
      where: { userId, habitId, date: localDateToUtcMidnight(date) },
    });
  }
}
