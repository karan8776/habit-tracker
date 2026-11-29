import { Injectable } from '@nestjs/common';
import type { IdentityInput, IdentityStatus } from '@habit/shared';
import { isRecordNotFound } from '../../common/records/prisma-errors.js';
import type { Identity } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export type IdentityChanges = Partial<{
  statement: string;
  why: string | null;
  goal: string | null;
  status: IdentityStatus;
}>;

/** The `identities` table. Every query is scoped by `userId`. */
@Injectable()
export class IdentitiesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Oldest first, the order the user created them. */
  list(userId: string, status?: IdentityStatus): Promise<Identity[]> {
    return this.prisma.identity.findMany({
      where: { userId, ...(status && { status }) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  find(userId: string, id: string): Promise<Identity | null> {
    return this.prisma.identity.findFirst({ where: { id, userId } });
  }

  async exists(userId: string, id: string): Promise<boolean> {
    return (await this.prisma.identity.count({ where: { id, userId } })) === 1;
  }

  /** Throws Prisma P2002 if the id is already taken (by this user or, unknowingly, another). */
  create(
    userId: string,
    id: string,
    input: Pick<IdentityInput, 'statement'> & { why: string | null; goal: string | null },
  ): Promise<Identity> {
    return this.prisma.identity.create({ data: { id, userId, ...input } });
  }

  /**
   * Compare-and-swap: applies the changes and bumps the version, but only if the record is still
   * at `version`. Returns null if it isn't (another device changed it first) or doesn't exist.
   */
  async updateIfVersion(
    userId: string,
    id: string,
    version: number,
    changes: IdentityChanges,
  ): Promise<Identity | null> {
    try {
      return await this.prisma.identity.update({
        where: { id, userId, version },
        data: { ...changes, version: { increment: 1 } },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }
}
