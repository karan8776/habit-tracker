import { Injectable } from '@nestjs/common';
import type { UpdateSettingsRequest } from '@habit/shared';
import type { Settings } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** The `settings` table: one row per user, keyed by `user_id`. */
@Injectable()
export class SettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the user's settings, creating the defaults if the row is somehow missing. */
  async get(userId: string): Promise<Settings> {
    const settings = await this.prisma.settings.findUnique({ where: { userId } });
    return (
      settings ?? this.prisma.settings.upsert({ where: { userId }, create: { userId }, update: {} })
    );
  }

  /** Writes only the given fields, so concurrent changes to other fields are kept. */
  update(userId: string, changes: UpdateSettingsRequest): Promise<Settings> {
    return this.prisma.settings.upsert({
      where: { userId },
      create: { userId, ...changes },
      update: changes,
    });
  }
}
