import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PgBoss } from 'pg-boss';
import type { Env } from '../../config/env.js';
import { PushSender } from '../push/push-sender.js';
import { RemindersService } from './reminders.service.js';

export const REMINDER_QUEUE = 'reminders.tick';

/**
 * Runs `RemindersService.tick()` every minute through pg-boss, a job queue that lives in the same
 * PostgreSQL database. pg-boss makes the schedule safe with several instances: the minute's job is
 * created once and handed to one worker, so reminders aren't sent twice (the `reminders_sent` table
 * is the second guard). Started explicitly by `worker.ts`, or by `main.ts` when RUN_WORKER is on.
 */
@Injectable()
export class ReminderWorker implements OnApplicationShutdown {
  private readonly logger = new Logger(ReminderWorker.name);
  private boss: PgBoss | undefined;

  constructor(
    private readonly reminders: RemindersService,
    private readonly sender: PushSender,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async start(): Promise<void> {
    if (this.boss) return;
    if (!this.sender.enabled) {
      this.logger.warn(
        'Push reminders are off: set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to turn them on',
      );
      return;
    }
    const connectionString =
      this.config.get('DIRECT_DATABASE_URL', { infer: true }) ??
      this.config.get('DATABASE_URL', { infer: true });
    const boss = new PgBoss({ connectionString });
    boss.on('error', (error) => this.logger.error(`Job queue error: ${error.message}`));
    await boss.start();
    await boss.createQueue(REMINDER_QUEUE);
    // Every minute. A tick that took longer than that is not stacked up behind the next one.
    await boss.schedule(REMINDER_QUEUE, '* * * * *');
    await boss.work(REMINDER_QUEUE, async () => {
      const result = await this.reminders.tick(new Date());
      if (result.sent || result.failed || result.removedSubscriptions) {
        this.logger.log(
          `Reminders: ${result.sent} sent, ${result.failed} failed, ` +
            `${result.removedSubscriptions} dead subscriptions removed`,
        );
      }
    });
    this.boss = boss;
    this.logger.log('Reminder worker started (every minute)');
  }

  async stop(): Promise<void> {
    const boss = this.boss;
    this.boss = undefined;
    await boss?.stop({ graceful: true, timeout: 10_000 });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.stop();
  }
}
