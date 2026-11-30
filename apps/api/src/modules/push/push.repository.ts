import { Injectable } from '@nestjs/common';
import type { PushSubscriptionRequest } from '@habit/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

/** The `push_subscriptions` table, always scoped by the owner. */
@Injectable()
export class PushRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Saves a browser's subscription. The endpoint is unique, so a browser that registers again (new
   * keys after a re-subscribe, or another account signed in on the same browser) updates its row
   * instead of adding one. Returns whether the row is new.
   */
  async register(
    userId: string,
    sessionId: string,
    input: PushSubscriptionRequest,
  ): Promise<{ id: string; created: boolean }> {
    const existing = await this.prisma.pushSubscription.findUnique({
      where: { endpoint: input.endpoint },
      select: { id: true },
    });
    const data = {
      userId,
      sessionId,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    };
    const row = await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { ...data, endpoint: input.endpoint },
      update: data,
      select: { id: true },
    });
    return { id: row.id, created: !existing };
  }

  /** Removes the caller's own subscription. False for an unknown id or another user's. */
  async delete(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.pushSubscription.deleteMany({ where: { id, userId } });
    return count === 1;
  }

  async deleteByEndpoint(endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint } });
  }
}
