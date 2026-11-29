import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema, CHECK_IN_BEFORE_START, HabitEntrySchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, loginDevice, registerUser, type TestDevice } from './helpers/auth.js';
import { breakHabitBody, buildHabitBody, createHabit, daysAgo, today } from './helpers/designer.js';
import { checkIn, listEntries } from './helpers/tracker.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

/** A daily check habit that started `days` days ago, so past days can be logged. */
const dailyCheck = (days = 30, overrides: Record<string, unknown> = {}) =>
  buildHabitBody({
    schedule: { type: 'daily' },
    measure: { type: 'check' },
    startDate: daysAgo(days),
    ...overrides,
  });

describe('Entries (check-ins)', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
    post: (path: string) => http().post(`${API}${path}`).set('Authorization', bearer(device)),
  });

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('PUT /habits/:habitId/entries/:date (upsert)', () => {
    it('logs the day: 200 with the entry, and it is listed', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const res = await as(alice)
        .put(`/habits/${habit.id}/entries/${today()}`)
        .send({ status: 'minimum', note: '  Tired, did 2 minutes ' })
        .expect(200);

      const entry = HabitEntrySchema.strict().parse(res.body);
      expect(entry).toMatchObject({
        habitId: habit.id,
        date: today(),
        status: 'minimum',
        value: null,
        note: 'Tired, did 2 minutes',
        skipReason: null,
        version: 1,
      });
      expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toEqual([entry]);
    });

    it('is idempotent: a retry changes nothing; a new status updates the same row', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const first = await checkIn(app, alice, habit.id, daysAgo(1));
      const retry = await checkIn(app, alice, habit.id, daysAgo(1));
      expect(retry).toEqual(first);

      const changed = await checkIn(app, alice, habit.id, daysAgo(1), {
        status: 'skipped',
        skipReason: 'Travel',
      });
      expect(changed).toMatchObject({ id: first.id, status: 'skipped', version: 2 });
      expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toHaveLength(1);
    });

    it('a PUT replaces the whole entry: fields left out are cleared', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      await checkIn(app, alice, habit.id, today(), { status: 'done', note: 'Felt great' });
      const replaced = await checkIn(app, alice, habit.id, today(), { status: 'done' });
      expect(replaced.note).toBeNull();
    });

    it('two devices checking in the same day at once end up with one entry', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const laptop = await loginDevice(app, alice);
      await Promise.all([
        checkIn(app, alice, habit.id, today(), { status: 'done' }),
        checkIn(app, laptop, habit.id, today(), { status: 'minimum' }),
        checkIn(app, alice, habit.id, today(), { status: 'done', note: 'phone' }),
      ]);
      expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toHaveLength(1);
    });

    it('count habits: the value decides done or minimum, against that day’s target', async () => {
      const habit = await createHabit(
        app,
        alice,
        buildHabitBody({
          schedule: { type: 'daily' },
          measure: { type: 'count', target: 20, unit: 'push-ups' },
          startDate: daysAgo(10),
        }),
      );
      expect(
        await checkIn(app, alice, habit.id, daysAgo(2), { status: 'minimum', value: 25 }),
      ).toMatchObject({ status: 'done', value: 25 });
      expect(
        await checkIn(app, alice, habit.id, daysAgo(1), { status: 'done', value: 12.5 }),
      ).toMatchObject({ status: 'minimum', value: 12.5 });
    });

    it('a paused habit can still be back-filled', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      await as(alice).post(`/habits/${habit.id}/pause`).send({ today: today() }).expect(200);
      await checkIn(app, alice, habit.id, daysAgo(3));
    });

    it('an archived habit is 409 ARCHIVED (restore it first), with the habit as `current`', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      await as(alice).post(`/habits/${habit.id}/archive`).send({ today: today() }).expect(200);
      const res = await as(alice)
        .put(`/habits/${habit.id}/entries/${today()}`)
        .send({ status: 'done' })
        .expect(409);
      expect(errorBody(res)).toMatchObject({ code: 'ARCHIVED', current: { id: habit.id } });
      await as(alice).delete(`/habits/${habit.id}/entries/${today()}`).expect(409);
    });
  });

  describe('validation', () => {
    it.each([
      ['an impossible date', '2026-02-30', { status: 'done' }, 'date'],
      ['an unknown status', 'today', { status: 'great' }, 'status'],
      ['a value with a skip', 'today', { status: 'skipped', value: 3 }, 'value'],
      ['a skip reason with done', 'today', { status: 'done', skipReason: 'Sick' }, 'skipReason'],
      ['a value for a yes / no habit', 'today', { status: 'done', value: 3 }, 'value'],
    ])('rejects %s', async (_label, date, body, path) => {
      const habit = await createHabit(app, alice, dailyCheck());
      const day = date === 'today' ? today() : date;
      const res = await as(alice).put(`/habits/${habit.id}/entries/${day}`).send(body).expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
      expect(errorBody(res).details?.[0]?.path).toBe(path);
    });

    it('future days can’t be logged, nor days before the habit started', async () => {
      const habit = await createHabit(app, alice, dailyCheck(2));
      const future = await as(alice)
        .put(`/habits/${habit.id}/entries/2099-01-01`)
        .send({ status: 'done' })
        .expect(400);
      expect(errorBody(future).details?.[0]?.path).toBe('date');
      const early = await as(alice)
        .put(`/habits/${habit.id}/entries/${daysAgo(3)}`)
        .send({ status: 'done' })
        .expect(400);
      expect(errorBody(early).message).toBe(CHECK_IN_BEFORE_START);
    });

    it('a break habit has no 2-minute version', async () => {
      const habit = await createHabit(app, alice, breakHabitBody({ startDate: daysAgo(2) }));
      const res = await as(alice)
        .put(`/habits/${habit.id}/entries/${today()}`)
        .send({ status: 'minimum' })
        .expect(400);
      expect(errorBody(res).details?.[0]?.path).toBe('status');
      await checkIn(app, alice, habit.id, daysAgo(1), { status: 'missed' }); // slipped
    });
  });

  describe('DELETE /habits/:habitId/entries/:date (undo)', () => {
    it('removes the entry, and repeating it is fine', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      await checkIn(app, alice, habit.id, today());
      await as(alice).delete(`/habits/${habit.id}/entries/${today()}`).expect(204);
      await as(alice).delete(`/habits/${habit.id}/entries/${today()}`).expect(204);
      expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toEqual([]);
    });
  });

  describe('GET /entries (date ranges)', () => {
    it('from and to are inclusive; habitId filters; oldest first', async () => {
      const device = await registerUser(app);
      const run = await createHabit(app, device, dailyCheck(10));
      const read = await createHabit(app, device, dailyCheck(10, { name: 'Read' }));
      for (const days of [5, 4, 3, 2]) await checkIn(app, device, run.id, daysAgo(days));
      await checkIn(app, device, read.id, daysAgo(3));

      const range = await listEntries(app, device, `?from=${daysAgo(4)}&to=${daysAgo(3)}`);
      // Oldest day first (the order of two habits on the same day isn't part of the contract).
      expect(range.map((e) => e.date)).toEqual([daysAgo(4), daysAgo(3), daysAgo(3)]);
      expect(range.map((e) => `${e.date} ${e.habitId === run.id ? 'run' : 'read'}`).sort()).toEqual(
        [`${daysAgo(3)} read`, `${daysAgo(3)} run`, `${daysAgo(4)} run`].sort(),
      );
      const onlyRead = await listEntries(app, device, `?habitId=${read.id}&from=${daysAgo(10)}`);
      expect(onlyRead.map((e) => e.date)).toEqual([daysAgo(3)]);
    });

    it('without from: the last 90 days', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck(200));
      await checkIn(app, device, habit.id, daysAgo(150));
      await checkIn(app, device, habit.id, daysAgo(60));
      expect((await listEntries(app, device)).map((e) => e.date)).toEqual([daysAgo(60)]);
      expect(await listEntries(app, device, `?from=${daysAgo(200)}`)).toHaveLength(2);
    });

    it('rejects from after to', async () => {
      const res = await as(alice)
        .get(`/entries?from=${today()}&to=${daysAgo(1)}`)
        .expect(400);
      expect(errorBody(res).details?.[0]?.path).toBe('to');
    });

    it('answers 304 when nothing changed (ETag), so the 60 s refresh is cheap', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      await checkIn(app, device, habit.id, today());
      const first = await as(device).get('/entries').expect(200);
      const etag = first.headers['etag'] as string;
      expect(etag).toBeTruthy();
      await as(device).get('/entries').set('If-None-Match', etag).expect(304);
      await checkIn(app, device, habit.id, daysAgo(1));
      await as(device).get('/entries').set('If-None-Match', etag).expect(200);
    });
  });

  describe('user isolation', () => {
    it('another user gets 404 for every entry endpoint, and nothing changes', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const entry = await checkIn(app, alice, habit.id, daysAgo(1), { status: 'done', note: 'A' });
      const bob = await registerUser(app);

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.get(`${API}/entries?habitId=${habit.id}`),
          (h) =>
            h.put(`${API}/habits/${habit.id}/entries/${daysAgo(1)}`).send({ status: 'missed' }),
          (h) => h.put(`${API}/habits/${habit.id}/entries/${today()}`).send({ status: 'done' }),
          (h) => h.delete(`${API}/habits/${habit.id}/entries/${daysAgo(1)}`),
        ],
        ownerStillSees: async () => {
          expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toEqual([entry]);
        },
      });
      expect(await listEntries(app, bob, `?from=${daysAgo(400)}`)).toEqual([]);
    });
  });

  describe('account deletion', () => {
    it('deletes the user’s entries', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      await checkIn(app, device, habit.id, today());
      await http()
        .delete(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ password: device.password })
        .expect(204);
      const prisma = app.get(PrismaService);
      expect(await prisma.habitEntry.count({ where: { userId: device.userId } })).toBe(0);
    });
  });
});
