import { Injectable } from '@nestjs/common';
import type { Habit, HabitStatus } from '@habit/shared';
import { isRecordNotFound } from '../../common/records/prisma-errors.js';
import type { Habit as HabitRow } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toHabitColumns } from './habits.mapper.js';

/** The `habits` table. Every query is scoped by `userId`. */
@Injectable()
export class HabitsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** In display order: by sortOrder, then oldest first. */
  list(userId: string, status?: HabitStatus): Promise<HabitRow[]> {
    return this.prisma.habit.findMany({
      where: { userId, ...(status && { status }) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  find(userId: string, id: string): Promise<HabitRow | null> {
    return this.prisma.habit.findFirst({ where: { id, userId } });
  }

  findMany(userId: string, ids: readonly string[]): Promise<HabitRow[]> {
    return this.prisma.habit.findMany({ where: { userId, id: { in: [...ids] } } });
  }

  async exists(userId: string, id: string): Promise<boolean> {
    return (await this.prisma.habit.count({ where: { id, userId } })) === 1;
  }

  /** The next free position at the end of the user's list. */
  async nextSortOrder(userId: string): Promise<number> {
    const { _max } = await this.prisma.habit.aggregate({
      where: { userId },
      _max: { sortOrder: true },
    });
    return (_max.sortOrder ?? -1) + 1;
  }

  /** Throws Prisma P2002 if the id is already taken (by this user or, unknowingly, another). */
  create(userId: string, habit: Habit): Promise<HabitRow> {
    return this.prisma.habit.create({ data: { id: habit.id, userId, ...toHabitColumns(habit) } });
  }

  /**
   * Compare-and-swap: writes the habit and bumps the version, but only if the row is still at
   * `version`. Returns null if it isn't (another device changed it first) or doesn't exist.
   */
  async updateIfVersion(userId: string, version: number, habit: Habit): Promise<HabitRow | null> {
    try {
      return await this.prisma.habit.update({
        where: { id: habit.id, userId, version },
        data: { ...toHabitColumns(habit), version: { increment: 1 } },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /**
   * Sets several habits' positions in one transaction. The order is presentation only: it doesn't
   * bump `version`, so reordering on one device never makes an edit on another one conflict.
   */
  async setSortOrders(userId: string, sortOrders: ReadonlyMap<string, number>): Promise<void> {
    await this.prisma.$transaction(
      [...sortOrders].map(([id, sortOrder]) =>
        this.prisma.habit.updateMany({ where: { id, userId }, data: { sortOrder } }),
      ),
    );
  }
}
