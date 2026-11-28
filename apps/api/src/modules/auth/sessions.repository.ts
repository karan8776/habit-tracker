import { Injectable } from '@nestjs/common';
import type { Session } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface NewSession {
  id: string;
  userId: string;
  refreshTokenHash: string;
  deviceName?: string;
  userAgent?: string;
  expiresAt: Date;
}

/** Sessions (one per logged-in device). Every query that serves a user is scoped by `userId`. */
@Injectable()
export class SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(session: NewSession): Promise<Session> {
    return this.prisma.session.create({ data: session });
  }

  /**
   * Looks a session up by the id inside a refresh token. Not user-scoped on purpose: the refresh
   * token itself is the credential, and its secret is checked against the stored hash.
   */
  findById(id: string): Promise<Session | null> {
    return this.prisma.session.findUnique({ where: { id } });
  }

  /** True if the session exists, belongs to the user, and is neither revoked nor expired. */
  async isActive(id: string, userId: string, now: Date): Promise<boolean> {
    const count = await this.prisma.session.count({
      where: { id, userId, revokedAt: null, expiresAt: { gt: now } },
    });
    return count === 1;
  }

  listActive(userId: string, now: Date): Promise<Session[]> {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  /**
   * Replaces the refresh token, but only if it is still `fromHash` (compare-and-swap), so two
   * concurrent refreshes with the same token can't both rotate it. Returns false if it lost.
   */
  async rotate(
    id: string,
    change: { fromHash: string; toHash: string; now: Date; expiresAt: Date },
  ): Promise<boolean> {
    const { count } = await this.prisma.session.updateMany({
      where: { id, refreshTokenHash: change.fromHash, revokedAt: null },
      data: {
        refreshTokenHash: change.toHash,
        previousTokenHash: change.fromHash,
        rotatedAt: change.now,
        lastUsedAt: change.now,
        expiresAt: change.expiresAt,
      },
    });
    return count === 1;
  }

  async touch(id: string, now: Date): Promise<void> {
    await this.prisma.session.updateMany({ where: { id }, data: { lastUsedAt: now } });
  }

  /** Revokes one session by id (refresh token reuse, logout). */
  async revoke(id: string, now: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  /** Revokes one of the user's active sessions. False if there is no such session for this user. */
  async revokeForUser(id: string, userId: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.session.updateMany({
      where: { id, userId, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    return count === 1;
  }

  /** "Sign out all other devices". Returns how many were signed out. */
  async revokeAllExcept(userId: string, keepSessionId: string, now: Date): Promise<number> {
    const { count } = await this.prisma.session.updateMany({
      where: { userId, id: { not: keepSessionId }, revokedAt: null },
      data: { revokedAt: now },
    });
    return count;
  }

  /** Housekeeping at login: drops the user's sessions that ended long enough ago. */
  async deleteEnded(userId: string, endedBefore: Date): Promise<void> {
    await this.prisma.session.deleteMany({
      where: {
        userId,
        OR: [{ expiresAt: { lt: endedBefore } }, { revokedAt: { lt: endedBefore } }],
      },
    });
  }
}
