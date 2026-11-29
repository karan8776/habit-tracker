import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiErrorBodySchema,
  CHECK_IN_BEFORE_START,
  SlipPatternsSchema,
  SlipUpSchema,
  UNKNOWN_PLAN,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, loginDevice, registerUser, type TestDevice } from './helpers/auth.js';
import { breakHabitBody, buildHabitBody, createHabit, daysAgo, today } from './helpers/designer.js';
import { createPlan, listPlans, listSlipUps, logSlip, slipBody } from './helpers/slip-ups.js';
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

const newPlan = (overrides: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  category: 'energy',
  ifTrigger: 'I’m exhausted after work',
  thenResponse: 'do only the 2-minute version',
  ...overrides,
});

describe('Slip-ups', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    post: (path: string) => http().post(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
  });
  const entryOn = async (device: TestDevice, habitId: string, date: string) =>
    (await listEntries(app, device, `?habitId=${habitId}&from=${daysAgo(60)}`)).find(
      (entry) => entry.date === date,
    );

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  describe('PUT /slip-ups/:id (one transaction)', () => {
    it('logs the slip, marks the day missed, counts the plan and creates the new plan', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const plan = await createPlan(app, alice, habit.id, { category: 'energy' });
      const created = newPlan();
      const id = randomUUID();

      const res = await as(alice)
        .put(`/slip-ups/${id}`)
        .send(
          slipBody(habit.id, {
            date: daysAgo(1),
            obstaclePlanId: plan.id,
            planOutcome: 'used-failed',
            lawToStrengthen: 'easy',
            newPlan: created,
          }),
        )
        .expect(201);
      const slip = SlipUpSchema.strict().parse(res.body);
      expect(slip).toMatchObject({
        id,
        habitId: habit.id,
        date: daysAgo(1),
        category: 'energy',
        whatHappened: 'Exhausted after work',
        obstaclePlanId: plan.id,
        planOutcome: 'used-failed',
        lawToStrengthen: 'easy',
        newPlanCreated: created.id,
        version: 1,
      });

      expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toEqual([slip]);
      expect(await entryOn(alice, habit.id, daysAgo(1))).toMatchObject({ status: 'missed' });
      const plans = await listPlans(app, alice, `?habitId=${habit.id}`);
      // timesUsed is a counter: the plan's version (If-Match) doesn't move.
      expect(plans.find((p) => p.id === plan.id)).toMatchObject({ timesUsed: 1, version: 1 });
      expect(plans.find((p) => p.id === created.id)).toMatchObject({
        habitId: habit.id,
        category: 'energy',
        ifTrigger: 'I’m exhausted after work',
        thenResponse: 'do only the 2-minute version',
        timesUsed: 0,
        active: true,
      });
    });

    it('is idempotent: a retry returns the slip (200) and nothing happens twice', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const plan = await createPlan(app, alice, habit.id);
      const id = randomUUID();
      const body = slipBody(habit.id, {
        obstaclePlanId: plan.id,
        planOutcome: 'used-worked',
        newPlan: newPlan(),
      });
      const first = await as(alice).put(`/slip-ups/${id}`).send(body).expect(201);
      // The user checks the day in after all; then the slip is sent again (an offline retry).
      await checkIn(app, alice, habit.id, today(), { status: 'minimum' });
      const retry = await as(alice).put(`/slip-ups/${id}`).send(body).expect(200);
      expect(retry.body).toEqual(first.body);

      expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toHaveLength(1);
      expect(await entryOn(alice, habit.id, today())).toMatchObject({ status: 'minimum' });
      const plans = await listPlans(app, alice, `?habitId=${habit.id}`);
      expect(plans).toHaveLength(2);
      expect(plans.find((p) => p.id === plan.id)?.timesUsed).toBe(1);
    });

    it('a day already checked in becomes missed (keeping its note); a missed day is left alone', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const done = await checkIn(app, alice, habit.id, daysAgo(2), {
        status: 'done',
        note: 'Felt great',
      });
      await logSlip(app, alice, habit.id, { date: daysAgo(2) });
      expect(await entryOn(alice, habit.id, daysAgo(2))).toMatchObject({
        id: done.id,
        status: 'missed',
        note: 'Felt great',
        version: 2,
      });

      const missed = await checkIn(app, alice, habit.id, daysAgo(1), { status: 'missed' });
      await logSlip(app, alice, habit.id, { date: daysAgo(1) });
      expect(await entryOn(alice, habit.id, daysAgo(1))).toEqual(missed);
    });

    it('more than one slip a day is fine, with one entry; a break habit’s slip is logged too', async () => {
      const habit = await createHabit(app, alice, breakHabitBody({ startDate: daysAgo(5) }));
      await logSlip(app, alice, habit.id, { category: 'emotional' });
      await logSlip(app, alice, habit.id, { category: 'social' });
      expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toHaveLength(2);
      expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toHaveLength(1);
    });

    it('is ONE transaction: a failure in its last step leaves everything as it was', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const plan = await createPlan(app, alice, habit.id);
      const before = await checkIn(app, alice, habit.id, today(), { status: 'done' });
      const prisma = app.get(PrismaService);
      const transaction = prisma.$transaction.bind(prisma) as (...args: unknown[]) => unknown;
      // Counting the plan's use (the last write) fails, after the new plan, the slip and the entry.
      vi.spyOn(prisma, '$transaction').mockImplementationOnce(((
        run: (tx: unknown) => unknown,
        options: unknown,
      ) =>
        transaction(
          (tx: Record<string, unknown>) =>
            run(
              new Proxy(tx, {
                get: (target, key) =>
                  key === 'obstaclePlan'
                    ? new Proxy(target[key] as object, {
                        get: (delegate, method) =>
                          method === 'updateMany'
                            ? () => Promise.reject(new Error('disk full'))
                            : (delegate as Record<PropertyKey, unknown>)[method],
                      })
                    : target[key as string],
              }),
            ),
          options,
        )) as never);

      const res = await as(alice)
        .put(`/slip-ups/${randomUUID()}`)
        .send(
          slipBody(habit.id, {
            obstaclePlanId: plan.id,
            planOutcome: 'used-failed',
            newPlan: newPlan(),
          }),
        )
        .expect(500);
      expect(errorBody(res).code).toBe('INTERNAL');
      expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toEqual([]);
      expect(await entryOn(alice, habit.id, today())).toEqual(before);
      expect(await listPlans(app, alice, `?habitId=${habit.id}`)).toEqual([plan]);
    });

    it('two devices sending the same slip at once, or a slip and a check-in, end up consistent', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const laptop = await loginDevice(app, alice);
      const id = randomUUID();
      const body = slipBody(habit.id);
      const results = await Promise.all([
        as(alice).put(`/slip-ups/${id}`).send(body),
        as(laptop).put(`/slip-ups/${id}`).send(body),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
      expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toHaveLength(1);

      const other = await createHabit(app, alice, dailyCheck());
      await Promise.all([
        logSlip(app, alice, other.id, { date: daysAgo(1) }),
        checkIn(app, laptop, other.id, daysAgo(1), { status: 'missed', note: 'laptop' }),
      ]);
      expect(await listEntries(app, alice, `?habitId=${other.id}`)).toHaveLength(1);
      expect(await listSlipUps(app, alice, `?habitId=${other.id}`)).toHaveLength(1);
    });
  });

  describe('validation', () => {
    it.each([
      ['no recovery action', { recoveryAction: ' ' }, 'recoveryAction'],
      ['nothing about what happened', { whatHappened: '' }, 'whatHappened'],
      ['an unknown category', { category: 'weather' }, 'category'],
      ['a used plan without naming it', { planOutcome: 'used-worked' }, 'obstaclePlanId'],
      ['an unknown law', { lawToStrengthen: 'willpower' }, 'lawToStrengthen'],
      ['an impossible date', { date: '2026-02-30' }, 'date'],
    ])('rejects %s', async (_label, overrides, path) => {
      const habit = await createHabit(app, alice, dailyCheck());
      const res = await as(alice)
        .put(`/slip-ups/${randomUUID()}`)
        .send(slipBody(habit.id, overrides))
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
      expect(errorBody(res).details?.[0]?.path).toBe(path);
    });

    it('never a future day, nor a day before the habit started', async () => {
      const habit = await createHabit(app, alice, dailyCheck(2));
      const future = await as(alice)
        .put(`/slip-ups/${randomUUID()}`)
        .send(slipBody(habit.id, { date: '2099-01-01' }))
        .expect(400);
      expect(errorBody(future).details?.[0]?.path).toBe('date');
      const early = await as(alice)
        .put(`/slip-ups/${randomUUID()}`)
        .send(slipBody(habit.id, { date: daysAgo(3) }))
        .expect(400);
      expect(errorBody(early).message).toBe(CHECK_IN_BEFORE_START);
    });

    it('the plan must be one of this habit’s', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const otherHabit = await createHabit(app, alice, dailyCheck());
      const plan = await createPlan(app, alice, otherHabit.id);
      const res = await as(alice)
        .put(`/slip-ups/${randomUUID()}`)
        .send(slipBody(habit.id, { obstaclePlanId: plan.id, planOutcome: 'not-used' }))
        .expect(400);
      expect(errorBody(res)).toMatchObject({
        message: UNKNOWN_PLAN,
        details: [{ path: 'obstaclePlanId' }],
      });
    });

    it('an archived habit is 409 ARCHIVED; a paused one can still get a slip', async () => {
      const paused = await createHabit(app, alice, dailyCheck());
      await as(alice).post(`/habits/${paused.id}/pause`).send({ today: today() }).expect(200);
      await logSlip(app, alice, paused.id, { date: daysAgo(1) });

      const archived = await createHabit(app, alice, dailyCheck());
      await as(alice).post(`/habits/${archived.id}/archive`).send({ today: today() }).expect(200);
      const res = await as(alice)
        .put(`/slip-ups/${randomUUID()}`)
        .send(slipBody(archived.id))
        .expect(409);
      expect(errorBody(res)).toMatchObject({ code: 'ARCHIVED', current: { id: archived.id } });
    });
  });

  describe('deleting a plan', () => {
    it('keeps the slip-ups that used it, still pointing at it', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const plan = await createPlan(app, alice, habit.id);
      const slip = await logSlip(app, alice, habit.id, {
        obstaclePlanId: plan.id,
        planOutcome: 'used-worked',
      });
      await as(alice).delete(`/plans/${plan.id}`).expect(204);
      expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toEqual([slip]);

      // A slip that waited offline while another device deleted the plan still lands.
      await logSlip(app, alice, habit.id, { obstaclePlanId: plan.id, planOutcome: 'used-failed' });
    });
  });

  describe('GET /slip-ups and /slip-ups/patterns', () => {
    it('filters by range and habit, oldest first; without from, the last 90 days', async () => {
      const device = await registerUser(app);
      const run = await createHabit(app, device, dailyCheck(200));
      const read = await createHabit(app, device, dailyCheck(200, { name: 'Read' }));
      await logSlip(app, device, run.id, { date: daysAgo(120) });
      await logSlip(app, device, run.id, { date: daysAgo(3) });
      await logSlip(app, device, read.id, { date: daysAgo(5) });

      expect((await listSlipUps(app, device)).map((s) => s.date)).toEqual([daysAgo(5), daysAgo(3)]);
      expect(await listSlipUps(app, device, `?from=${daysAgo(200)}`)).toHaveLength(3);
      expect(
        (await listSlipUps(app, device, `?habitId=${run.id}&from=${daysAgo(4)}&to=${today()}`)).map(
          (s) => s.date,
        ),
      ).toEqual([daysAgo(3)]);
      await as(device)
        .get(`/slip-ups?from=${today()}&to=${daysAgo(1)}`)
        .expect(400);
    });

    it('patterns: counts by category, weekday and law, plus plan effectiveness', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck(30));
      const plan = await createPlan(app, device, habit.id);
      await logSlip(app, device, habit.id, {
        date: daysAgo(2),
        category: 'time',
        obstaclePlanId: plan.id,
        planOutcome: 'used-worked',
        lawToStrengthen: 'obvious',
      });
      await logSlip(app, device, habit.id, {
        date: daysAgo(1),
        category: 'time',
        obstaclePlanId: plan.id,
        planOutcome: 'used-failed',
      });
      await logSlip(app, device, habit.id, { date: daysAgo(1), category: 'social' });

      const res = await as(device)
        .get(`/slip-ups/patterns?from=${daysAgo(7)}`)
        .expect(200);
      const patterns = SlipPatternsSchema.parse(res.body);
      expect(patterns).toMatchObject({
        total: 3,
        byCategory: { time: 2, social: 1, energy: 0 },
        byLaw: { obvious: 1, easy: 0 },
        undiagnosed: 2,
        plans: { used: 2, worked: 1, rate: 0.5 },
        byPlan: [{ obstaclePlanId: plan.id, used: 2, worked: 1, rate: 0.5 }],
      });
      expect(patterns.byWeekday.reduce((a, b) => a + b, 0)).toBe(3);
      const yesterday = new Date(`${daysAgo(1)}T00:00:00Z`).getUTCDay();
      expect(patterns.byWeekday[yesterday]).toBe(2);
    });

    it('answers 304 when nothing changed (ETag)', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      await logSlip(app, device, habit.id);
      const first = await as(device).get('/slip-ups').expect(200);
      const etag = first.headers['etag'] as string;
      await as(device).get('/slip-ups').set('If-None-Match', etag).expect(304);
      await logSlip(app, device, habit.id);
      await as(device).get('/slip-ups').set('If-None-Match', etag).expect(200);
    });
  });

  describe('user isolation', () => {
    it('another user gets 404 for every slip-up endpoint, and nothing changes', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const slip = await logSlip(app, alice, habit.id, { date: daysAgo(3) });
      const entriesBefore = await listEntries(app, alice, `?habitId=${habit.id}`);
      const bob = await registerUser(app);
      const bobsHabit = await createHabit(app, bob, dailyCheck());

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.get(`${API}/slip-ups?habitId=${habit.id}`),
          (h) => h.get(`${API}/slip-ups/patterns?habitId=${habit.id}`),
          (h) => h.put(`${API}/slip-ups/${randomUUID()}`).send(slipBody(habit.id)),
          // Alice's slip id, on Bob's own habit: never revealed.
          (h) => h.put(`${API}/slip-ups/${slip.id}`).send(slipBody(bobsHabit.id)),
        ],
        ownerStillSees: async () => {
          expect(await listSlipUps(app, alice, `?habitId=${habit.id}`)).toEqual([slip]);
          expect(await listEntries(app, alice, `?habitId=${habit.id}`)).toEqual(entriesBefore);
        },
      });
      // The colliding attempt was rolled back: Bob's day wasn't marked missed.
      expect(await listEntries(app, bob, `?habitId=${bobsHabit.id}`)).toEqual([]);
      expect(await listSlipUps(app, bob)).toEqual([]);
    });

    it('a slip can’t name another user’s plan (400, like any unknown plan)', async () => {
      const habit = await createHabit(app, alice, dailyCheck());
      const plan = await createPlan(app, alice, habit.id);
      const bob = await registerUser(app);
      const bobsHabit = await createHabit(app, bob, dailyCheck());
      const res = await as(bob)
        .put(`/slip-ups/${randomUUID()}`)
        .send(slipBody(bobsHabit.id, { obstaclePlanId: plan.id, planOutcome: 'used-worked' }))
        .expect(400);
      expect(errorBody(res).message).toBe(UNKNOWN_PLAN);
      expect((await listPlans(app, alice, `?habitId=${habit.id}`))[0]?.timesUsed).toBe(0);
    });
  });

  describe('account deletion', () => {
    it('deletes the user’s slip-ups', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      await logSlip(app, device, habit.id, { newPlan: newPlan() });
      await http()
        .delete(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ password: device.password })
        .expect(204);
      const prisma = app.get(PrismaService);
      expect(await prisma.slipUp.count({ where: { userId: device.userId } })).toBe(0);
      expect(await prisma.obstaclePlan.count({ where: { userId: device.userId } })).toBe(0);
    });
  });
});
