import { Injectable } from '@nestjs/common';
import {
  type EnvironmentCueEffect,
  type EnvironmentSpaceKind,
  type LocalDate,
  localDateToUtcMidnight,
} from '@habit/shared';
import { isRecordNotFound } from '../../common/records/prisma-errors.js';
import type { EnvironmentCue, EnvironmentSpace } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { EnvironmentSpaceWithCues } from './environment.mapper.js';

export type SpaceChanges = Partial<{ name: string; kind: EnvironmentSpaceKind }>;

export type CueColumns = {
  text: string;
  effect: EnvironmentCueEffect;
  change: string | null;
  changeDoneOn: LocalDate | null;
};

/** The `environment_spaces` and `environment_cues` tables. Every query is scoped by `userId`. */
@Injectable()
export class EnvironmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Every space with its cues, in display order. */
  listSpaces(userId: string): Promise<EnvironmentSpaceWithCues[]> {
    return this.prisma.environmentSpace.findMany({
      where: { userId },
      include: { cues: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  findSpace(userId: string, id: string): Promise<EnvironmentSpaceWithCues | null> {
    return this.prisma.environmentSpace.findFirst({
      where: { id, userId },
      include: { cues: true },
    });
  }

  findSpaces(userId: string, ids: readonly string[]): Promise<EnvironmentSpace[]> {
    return this.prisma.environmentSpace.findMany({ where: { userId, id: { in: [...ids] } } });
  }

  countSpaces(userId: string): Promise<number> {
    return this.prisma.environmentSpace.count({ where: { userId } });
  }

  async nextSortOrder(userId: string): Promise<number> {
    const { _max } = await this.prisma.environmentSpace.aggregate({
      where: { userId },
      _max: { sortOrder: true },
    });
    return (_max.sortOrder ?? -1) + 1;
  }

  /** Throws Prisma P2002 if the id is already taken. */
  createSpace(
    userId: string,
    id: string,
    input: { name: string; kind: EnvironmentSpaceKind },
    sortOrder: number,
  ): Promise<EnvironmentSpaceWithCues> {
    return this.prisma.environmentSpace.create({
      data: { id, userId, name: input.name, kind: input.kind, sortOrder },
      include: { cues: true },
    });
  }

  /** Null if the space doesn't exist (or isn't this user's). */
  async updateSpace(
    userId: string,
    id: string,
    changes: SpaceChanges,
  ): Promise<EnvironmentSpaceWithCues | null> {
    try {
      return await this.prisma.environmentSpace.update({
        where: { id, userId },
        data: changes,
        include: { cues: true },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /** True if a space was deleted (its cues go with it). */
  async deleteSpace(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.environmentSpace.deleteMany({ where: { id, userId } });
    return count > 0;
  }

  /** Sets several spaces' positions in one transaction. */
  async setSortOrders(userId: string, sortOrders: ReadonlyMap<string, number>): Promise<void> {
    await this.prisma.$transaction(
      [...sortOrders].map(([id, sortOrder]) =>
        this.prisma.environmentSpace.updateMany({ where: { id, userId }, data: { sortOrder } }),
      ),
    );
  }

  findCue(userId: string, id: string): Promise<EnvironmentCue | null> {
    return this.prisma.environmentCue.findFirst({ where: { id, userId } });
  }

  countCues(userId: string, spaceId: string): Promise<number> {
    return this.prisma.environmentCue.count({ where: { userId, spaceId } });
  }

  /** Throws Prisma P2002 if the id is already taken. */
  createCue(
    userId: string,
    id: string,
    spaceId: string,
    columns: Omit<CueColumns, 'changeDoneOn'>,
  ): Promise<EnvironmentCue> {
    return this.prisma.environmentCue.create({ data: { id, userId, spaceId, ...columns } });
  }

  /** Null if the cue doesn't exist (or isn't this user's). */
  async updateCue(
    userId: string,
    id: string,
    columns: Partial<CueColumns>,
  ): Promise<EnvironmentCue | null> {
    const { changeDoneOn, ...rest } = columns;
    try {
      return await this.prisma.environmentCue.update({
        where: { id, userId },
        data: {
          ...rest,
          ...(changeDoneOn !== undefined && {
            changeDoneOn: changeDoneOn ? localDateToUtcMidnight(changeDoneOn) : null,
          }),
        },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /** True if a cue was deleted. */
  async deleteCue(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.environmentCue.deleteMany({ where: { id, userId } });
    return count > 0;
  }
}
