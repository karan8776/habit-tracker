import { Injectable, Logger } from '@nestjs/common';
import {
  dueReminders,
  type EntryFacts,
  type Habit,
  type Reminder,
  utcMidnightToLocalDate,
  type Weekday,
} from '@habit/shared';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { PushRepository } from '../push/push.repository.js';
import { PushSender } from '../push/push-sender.js';

/** Users are loaded in batches, so one tick never holds every user in memory. */
const BATCH_SIZE = 200;
/** A review counts as "just done" for this long, so the reminder isn't sent right after one. */
const RECENT_REVIEW_DAYS = 6;
/** How long sent-reminder rows are kept (they only need to outlive a reminder's grace period). */
const SENT_RETENTION_DAYS = 3;
/** Entries are read from this far back, enough for a week in any time zone. */
const ENTRY_LOOKBACK_DAYS = 9;

export interface TickResult {
  users: number;
  sent: number;
  failed: number;
  removedSubscriptions: number;
}

/**
 * The reminder job (docs/02-architecture.md §7). Every minute it finds users with a subscribed
 * device, asks the shared rules which reminders are due in their time zone, and sends each one
 * once. All "is it due?" logic lives in `dueReminders()`; this class only does the I/O.
 */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pushes: PushRepository,
    private readonly sender: PushSender,
  ) {}

  async tick(now: Date = new Date()): Promise<TickResult> {
    const result: TickResult = { users: 0, sent: 0, failed: 0, removedSubscriptions: 0 };
    if (!this.sender.enabled) return result;

    let cursor: string | undefined;
    for (;;) {
      const users = await this.prisma.user.findMany({
        where: { pushSubscriptions: { some: this.liveSubscription(now) } },
        include: {
          settings: true,
          pushSubscriptions: { where: this.liveSubscription(now) },
        },
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      });
      if (users.length === 0) break;
      cursor = users[users.length - 1]?.id;

      const ids = users.map((user) => user.id);
      const [habits, entries, reviews] = await Promise.all([
        this.prisma.habit.findMany({ where: { userId: { in: ids }, status: 'active' } }),
        this.prisma.habitEntry.findMany({
          where: {
            userId: { in: ids },
            date: { gte: new Date(now.getTime() - ENTRY_LOOKBACK_DAYS * 86_400_000) },
          },
          select: { userId: true, habitId: true, date: true, status: true },
        }),
        this.prisma.weeklyReview.findMany({
          where: {
            userId: { in: ids },
            status: 'completed',
            completedAt: { gte: new Date(now.getTime() - RECENT_REVIEW_DAYS * 86_400_000) },
          },
          select: { userId: true },
        }),
      ]);
      const reviewed = new Set(reviews.map((review) => review.userId));

      for (const user of users) {
        const settings = user.settings;
        const timezone = settings?.timezone ?? 'UTC';
        let userHabits: Habit[];
        try {
          userHabits = habits.filter((h) => h.userId === user.id).map(toHabitResponse);
        } catch (error) {
          this.logger.error(
            `Skipping reminders for a user with an invalid habit: ${String(error)}`,
          );
          continue;
        }
        const userEntries: EntryFacts[] = entries
          .filter((e) => e.userId === user.id)
          .map((e) => ({
            habitId: e.habitId,
            date: utcMidnightToLocalDate(e.date),
            status: e.status as EntryFacts['status'],
          }));

        const due = dueReminders({
          now,
          timezone,
          weekStartsOn: (settings?.weekStartsOn ?? 1) as Weekday,
          reviewDay: (settings?.reviewDay ?? 0) as Weekday,
          habits: userHabits,
          entries: userEntries,
          reviewedRecently: reviewed.has(user.id),
        });
        if (due.length === 0) continue;

        result.users += 1;
        for (const reminder of due) {
          if (!(await this.claim(user.id, reminder, now))) continue;
          const outcome = await this.deliver(user.pushSubscriptions, reminder);
          result.sent += outcome.sent;
          result.failed += outcome.failed;
          result.removedSubscriptions += outcome.removed;
        }
      }
      if (users.length < BATCH_SIZE) break;
    }

    if (now.getUTCMinutes() === 0) await this.pruneSent(now);
    return result;
  }

  /** Only devices that are still signed in. */
  private liveSubscription(now: Date) {
    return {
      OR: [{ sessionId: null }, { session: { revokedAt: null, expiresAt: { gt: now } } }],
    };
  }

  /**
   * Records that this reminder is being sent. False if it already was: another worker, or an
   * earlier tick, got there first. Claiming *before* sending means a crash can lose a reminder
   * but never double-send it, which is the right trade for a nudge.
   */
  private async claim(userId: string, reminder: Reminder, now: Date): Promise<boolean> {
    try {
      await this.prisma.reminderSent.create({ data: { userId, key: reminder.key, sentAt: now } });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  private async deliver(
    subscriptions: readonly { endpoint: string; p256dh: string; auth: string }[],
    reminder: Reminder,
  ): Promise<{ sent: number; failed: number; removed: number }> {
    const outcome = { sent: 0, failed: 0, removed: 0 };
    const payload = {
      title: reminder.title.slice(0, 120),
      body: reminder.body.slice(0, 240),
      url: reminder.url,
      tag: reminder.key,
    };
    await Promise.all(
      subscriptions.map(async (subscription) => {
        const status = await this.sender.send(subscription, payload);
        if (status === 'sent') outcome.sent += 1;
        else if (status === 'gone') {
          await this.pushes.deleteByEndpoint(subscription.endpoint);
          outcome.removed += 1;
        } else outcome.failed += 1;
      }),
    );
    return outcome;
  }

  private async pruneSent(now: Date): Promise<void> {
    const before = new Date(now.getTime() - SENT_RETENTION_DAYS * 86_400_000);
    await this.prisma.reminderSent.deleteMany({ where: { sentAt: { lt: before } } });
  }
}
