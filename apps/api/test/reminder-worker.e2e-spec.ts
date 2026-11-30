import type { NestExpressApplication } from '@nestjs/platform-express';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PushSender } from '../src/modules/push/push-sender.js';
import { REMINDER_QUEUE, ReminderWorker } from '../src/modules/reminders/reminder-worker.js';
import { RemindersService } from '../src/modules/reminders/reminders.service.js';
import { createTestApp } from './create-test-app.js';
import { RecordingPushSender } from './helpers/push.js';
import { TEST_DATABASE_URL } from './test-env.js';

/** Waits until `check` stops throwing, so the test doesn't depend on a fixed sleep. */
async function eventually(check: () => void, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

describe('ReminderWorker (pg-boss)', () => {
  let app: NestExpressApplication;
  let worker: ReminderWorker;
  let client: PgBoss;
  const tick = vi.fn();

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(PushSender).useValue(new RecordingPushSender()),
    );
    vi.spyOn(app.get(RemindersService), 'tick').mockImplementation(() => {
      tick();
      return Promise.resolve({ users: 0, sent: 0, failed: 0, removedSubscriptions: 0 });
    });
    worker = app.get(ReminderWorker);
    await worker.start();
    client = new PgBoss({ connectionString: TEST_DATABASE_URL });
    await client.start();
  });

  afterAll(async () => {
    await client.stop({ graceful: false });
    await worker.stop();
    await app.close();
  });

  it('runs a tick for every job on the reminders queue', async () => {
    await client.send(REMINDER_QUEUE);
    await eventually(() => expect(tick).toHaveBeenCalledTimes(1));
    await client.send(REMINDER_QUEUE);
    await eventually(() => expect(tick).toHaveBeenCalledTimes(2));
  });

  it('keeps one every-minute schedule, however many times it starts', async () => {
    await worker.stop();
    await worker.start();
    const schedules = await client.getSchedules(REMINDER_QUEUE);
    expect(schedules).toHaveLength(1);
    expect(schedules[0]?.cron).toBe('* * * * *');
  });
});
