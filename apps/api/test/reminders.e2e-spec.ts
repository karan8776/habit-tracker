import type { NestExpressApplication } from '@nestjs/platform-express';
import { weekdayOf } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PushSender } from '../src/modules/push/push-sender.js';
import { RemindersService } from '../src/modules/reminders/reminders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser } from './helpers/auth.js';
import { buildHabitBody, createHabit, today } from './helpers/designer.js';
import { RecordingPushSender, subscriptionBody } from './helpers/push.js';
import { checkIn } from './helpers/tracker.js';

/** Today (UTC) at this clock time. A user in UTC reads it as the same time. */
const todayAt = (time: string) => new Date(`${today()}T${time}:00Z`);

describe('Reminders (the worker’s tick)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let reminders: RemindersService;
  const sender = new RecordingPushSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp((builder) => builder.overrideProvider(PushSender).useValue(sender));
    prisma = app.get(PrismaService);
    reminders = app.get(RemindersService);
  });

  afterAll(async () => {
    await app.close();
  });

  /** A user with one daily habit at 07:00 and one subscribed device. */
  async function setup(
    habit: Record<string, unknown> = {},
    settings: Record<string, unknown> = {},
  ) {
    const device = await registerUser(app);
    const body = subscriptionBody();
    await http()
      .post(`${API}/push/subscriptions`)
      .set('Authorization', bearer(device))
      .send(body)
      .expect(201);
    if (Object.keys(settings).length > 0) {
      await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(device))
        .send(settings)
        .expect(200);
    }
    const created = await createHabit(
      app,
      device,
      buildHabitBody({ schedule: { type: 'daily' }, ...habit }),
    );
    return { device, endpoint: body.endpoint, habit: created };
  }

  it('sends a habit’s reminder at its intention time, with the intention as the text', async () => {
    const { endpoint, habit } = await setup();
    await reminders.tick(todayAt('07:00'));
    expect(sender.to(endpoint)).toEqual([
      {
        title: 'Morning run',
        body: 'run 2 km · 7:00 · the park',
        url: '/',
        tag: `habit:${habit.id}:${today()}`,
      },
    ]);
  });

  it('sends nothing before the time, or long after it', async () => {
    const { endpoint } = await setup();
    await reminders.tick(todayAt('06:59'));
    await reminders.tick(todayAt('07:45'));
    expect(sender.to(endpoint)).toHaveLength(0);
  });

  it('sends each reminder once, however many times the tick runs', async () => {
    const { endpoint, device } = await setup();
    await reminders.tick(todayAt('07:00'));
    await reminders.tick(todayAt('07:00'));
    await reminders.tick(todayAt('07:01'));
    expect(sender.to(endpoint)).toHaveLength(1);
    expect(await prisma.reminderSent.count({ where: { userId: device.userId } })).toBe(1);
  });

  it('is safe when two workers tick at the same moment', async () => {
    const { endpoint } = await setup();
    await Promise.all([reminders.tick(todayAt('07:02')), reminders.tick(todayAt('07:02'))]);
    expect(sender.to(endpoint)).toHaveLength(1);
  });

  it('catches up a few minutes late, so a restart does not lose the reminder', async () => {
    const { endpoint } = await setup();
    await reminders.tick(todayAt('07:20'));
    expect(sender.to(endpoint)).toHaveLength(1);
  });

  it('skips a habit already checked in today', async () => {
    const { endpoint, device, habit } = await setup();
    await checkIn(app, device, habit.id, today(), { status: 'done' });
    await reminders.tick(todayAt('07:00'));
    expect(sender.to(endpoint)).toHaveLength(0);
  });

  it.each(['paused', 'archived'] as const)('skips a %s habit', async (action) => {
    const { endpoint, device, habit } = await setup();
    const path = action === 'paused' ? 'pause' : 'archive';
    await http()
      .post(`${API}/habits/${habit.id}/${path}`)
      .set('Authorization', bearer(device))
      .send({ today: today() })
      .expect(200);
    await reminders.tick(todayAt('07:00'));
    expect(sender.to(endpoint)).toHaveLength(0);
  });

  it('uses the user’s time zone', async () => {
    const { endpoint } = await setup({}, { timezone: 'Asia/Kolkata' });
    // 07:00 in Kolkata (UTC+5:30) is 01:30 UTC.
    await reminders.tick(todayAt('07:00'));
    expect(sender.to(endpoint)).toHaveLength(0);
    await reminders.tick(todayAt('01:30'));
    expect(sender.to(endpoint)).toHaveLength(1);
  });

  it('reaches every signed-in device, and only that user’s', async () => {
    const { device, endpoint } = await setup();
    const second = subscriptionBody();
    await http()
      .post(`${API}/push/subscriptions`)
      .set('Authorization', bearer(device))
      .send(second)
      .expect(201);
    const other = await setup();

    await reminders.tick(todayAt('07:00'));
    expect(sender.to(endpoint)).toHaveLength(1);
    expect(sender.to(second.endpoint)).toHaveLength(1);
    // The other user's device got only their own habit.
    const [theirs] = sender.to(other.endpoint);
    expect(theirs?.tag).toBe(`habit:${other.habit.id}:${today()}`);
    expect(sender.to(other.endpoint)).toHaveLength(1);
  });

  it('skips a device whose session was signed out', async () => {
    const { endpoint, device } = await setup();
    await prisma.session.update({
      where: { id: device.sessionId },
      data: { revokedAt: new Date() },
    });
    await reminders.tick(todayAt('07:00'));
    expect(sender.to(endpoint)).toHaveLength(0);
  });

  it('deletes a subscription the push service says is gone', async () => {
    const { endpoint, device } = await setup();
    sender.results.set(endpoint, 'gone');
    const result = await reminders.tick(todayAt('07:00'));
    expect(result.removedSubscriptions).toBeGreaterThanOrEqual(1);
    expect(await prisma.pushSubscription.count({ where: { userId: device.userId } })).toBe(0);
  });

  it('counts a temporary failure, keeps the subscription, and does not retry that reminder', async () => {
    const { endpoint, device } = await setup();
    sender.results.set(endpoint, 'failed');
    const result = await reminders.tick(todayAt('07:00'));
    expect(result.failed).toBeGreaterThanOrEqual(1);
    expect(await prisma.pushSubscription.count({ where: { userId: device.userId } })).toBe(1);
    sender.results.delete(endpoint);
    await reminders.tick(todayAt('07:01'));
    expect(sender.to(endpoint)).toHaveLength(0);
  });

  it('does nothing when the server has no VAPID keys', async () => {
    const { endpoint } = await setup();
    sender.enabled = false;
    try {
      expect(await reminders.tick(todayAt('07:00'))).toMatchObject({ sent: 0, users: 0 });
    } finally {
      sender.enabled = true;
    }
    expect(sender.to(endpoint)).toHaveLength(0);
  });

  describe('weekly review', () => {
    const reviewDay = weekdayOf(today());
    const reviewSetup = (habit: Record<string, unknown> = {}) =>
      // A habit with a late intention, so only the review reminder is due at 18:00.
      setup(
        {
          design: {
            ...buildHabitBody().design,
            obvious: {
              implementationIntention: { behavior: 'read', time: '22:00', location: 'the sofa' },
              environmentCue: 'Book on the pillow',
            },
          },
          ...habit,
        },
        { reviewDay },
      );

    it('reminds on the review day at 18:00', async () => {
      const { endpoint } = await reviewSetup();
      await reminders.tick(todayAt('18:00'));
      expect(sender.to(endpoint)).toEqual([
        {
          title: 'Time for your weekly review',
          body: 'Look back at the week, then choose one focus for the next.',
          url: '/review',
          tag: `review:${today()}`,
        },
      ]);
    });

    it('is not sent on another day', async () => {
      const { endpoint } = await setup({}, { reviewDay: (reviewDay + 1) % 7 });
      await reminders.tick(todayAt('18:00'));
      expect(sender.to(endpoint)).toHaveLength(0);
    });

    it('is not sent after a review was completed this week', async () => {
      const { endpoint, device } = await reviewSetup();
      await prisma.weeklyReview.create({
        data: {
          userId: device.userId,
          weekStart: new Date(`${today()}T00:00:00Z`),
          status: 'completed',
          completedAt: new Date(),
          updatedAt: new Date(),
        },
      });
      await reminders.tick(todayAt('18:00'));
      expect(sender.to(endpoint)).toHaveLength(0);
    });
  });

  it('forgets what it sent after a few days', async () => {
    const { device } = await setup();
    await reminders.tick(todayAt('07:00'));
    const old = new Date(Date.now() - 10 * 86_400_000);
    await prisma.reminderSent.updateMany({
      where: { userId: device.userId },
      data: { sentAt: old },
    });
    // Pruning runs on the hour.
    await reminders.tick(todayAt('09:00'));
    expect(await prisma.reminderSent.count({ where: { userId: device.userId } })).toBe(0);
  });
});
