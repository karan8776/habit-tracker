import { Injectable } from '@nestjs/common';
import type { HabitContract } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface ContractFields {
  commitment: string;
  consequence: string;
  partnerName: string | null;
  signedAt: Date | null;
}

/** The `habit_contracts` table. Every query is scoped by `userId`. */
@Injectable()
export class ContractsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<HabitContract[]> {
    return this.prisma.habitContract.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { habitId: 'asc' }],
    });
  }

  find(userId: string, habitId: string): Promise<HabitContract | null> {
    return this.prisma.habitContract.findFirst({ where: { habitId, userId } });
  }

  /** Whether the habit exists and is this user's. */
  async habitExists(userId: string, habitId: string): Promise<boolean> {
    return (await this.prisma.habit.count({ where: { id: habitId, userId } })) > 0;
  }

  create(userId: string, habitId: string, fields: ContractFields): Promise<HabitContract> {
    return this.prisma.habitContract.create({ data: { habitId, userId, ...fields } });
  }

  /** Null if there is no such contract (for this user). */
  async update(
    userId: string,
    habitId: string,
    fields: ContractFields,
  ): Promise<HabitContract | null> {
    const { count } = await this.prisma.habitContract.updateMany({
      where: { habitId, userId },
      data: fields,
    });
    return count > 0 ? this.find(userId, habitId) : null;
  }

  /** True if a contract was deleted. */
  async delete(userId: string, habitId: string): Promise<boolean> {
    const { count } = await this.prisma.habitContract.deleteMany({ where: { habitId, userId } });
    return count > 0;
  }
}
