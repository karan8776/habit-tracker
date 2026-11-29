import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  addDays,
  ApiErrorBodySchema,
  type Habit,
  HabitListResponseSchema,
  HabitSchema,
  MISSING_TWO_MINUTE_VERSION,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import {
  breakHabitBody,
  buildHabitBody,
  createHabit,
  createIdentity,
  daysAgo,
  today,
} from './helpers/designer.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;
const habitOf = (res: request.Response): Habit => HabitSchema.parse(res.body);
const listOf = (res: request.Response): Habit[] => HabitListResponseSchema.parse(res.body).items;

describe('Habits', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    patch: (path: string, version?: number) => {
      const req = http().patch(`${API}${path}`).set('Authorization', bearer(device));
      return version === undefined ? req : req.set('If-Match', String(version));
    },
    post: (path: string) => http().post(`${API}${path}`).set('Authorization', bearer(device)),
  });

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('PUT /habits/:id (idempotent create)', () => {
    it('creates a build habit: level 1, active, histories started', async () => {
      const identity = await createIdentity(app, alice);
      const id = randomUUID();
      const res = await as(alice)
        .put(`/habits/${id}`)
        .send(buildHabitBody({ identityId: identity.id }))
        .expect(201);

      const habit = HabitSchema.strict().parse(res.body);
      expect(habit).toMatchObject({
        id,
        identityId: identity.id,
        kind: 'build',
        name: 'Morning run',
        level: 1,
        status: 'active',
        version: 1,
        startDate: today(),
        pausePeriods: [],
        scheduleHistory: [{ from: today(), schedule: { type: 'specificDays', days: [1, 3, 5] } }],
        levelHistory: [
          { date: today(), level: 1, measure: { type: 'count', target: 2, unit: 'km' } },
        ],
      });
      expect(habit.design.easy.twoMinuteVersion).toBe('Put on running shoes');
    });

    it('creates a break habit with an "invisible" strategy and no intention', async () => {
      const res = await as(alice).put(`/habits/${randomUUID()}`).send(breakHabitBody()).expect(201);
      expect(habitOf(res)).toMatchObject({ kind: 'break', measure: { type: 'check' } });
    });

    it('repeating it (an offline retry) returns the same habit and creates no duplicate', async () => {
      const device = await registerUser(app);
      const id = randomUUID();
      const first = await as(device).put(`/habits/${id}`).send(buildHabitBody()).expect(201);
      const retry = await as(device)
        .put(`/habits/${id}`)
        .send(buildHabitBody({ name: 'Changed' }))
        .expect(200);
      expect(retry.body).toEqual(first.body);
      expect(listOf(await as(device).get('/habits'))).toHaveLength(1);
    });

    it('adds new habits at the end of the list', async () => {
      const device = await registerUser(app);
      const first = await createHabit(app, device);
      const second = await createHabit(app, device, breakHabitBody());
      expect([first.sortOrder, second.sortOrder]).toEqual([0, 1]);
    });
  });

  describe('validation (the server re-checks every rule)', () => {
    it('a build habit can’t be saved without its intention and 2-minute version', async () => {
      const res = await as(alice)
        .put(`/habits/${randomUUID()}`)
        .send(buildHabitBody({ design: { obvious: {}, easy: {} } }))
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
      expect(errorBody(res).details?.map((detail) => detail.path)).toEqual([
        'design.obvious.implementationIntention.behavior',
        'design.obvious.implementationIntention.time',
        'design.obvious.implementationIntention.location',
        'design.easy.twoMinuteVersion',
      ]);
    });

    it('a break habit needs a strategy and a check measure', async () => {
      const res = await as(alice)
        .put(`/habits/${randomUUID()}`)
        .send(breakHabitBody({ design: {}, measure: { type: 'duration', targetMinutes: 5 } }))
        .expect(400);
      expect(errorBody(res).details?.map((detail) => detail.path)).toEqual([
        'design.easy.frictionReducers',
        'measure.type',
      ]);
    });

    it.each([
      ['a bad schedule', { schedule: { type: 'specificDays', days: [] } }, 'schedule.days'],
      ['an impossible start date', { startDate: '2026-02-30' }, 'startDate'],
      ['a bad colour', { color: 'chartreuse' }, 'color'],
      ['a long name', { name: 'x'.repeat(61) }, 'name'],
    ])('rejects %s', async (_label, overrides, path) => {
      const res = await as(alice).put(`/habits/${randomUUID()}`).send(buildHabitBody(overrides));
      expect(res.status).toBe(400);
      expect(errorBody(res).details?.[0]?.path).toBe(path);
    });

    it('the identity and the stacked-after habit must be the user’s own', async () => {
      const bob = await registerUser(app);
      const bobsIdentity = await createIdentity(app, bob);
      const bobsHabit = await createHabit(app, bob);

      const identity = await as(alice)
        .put(`/habits/${randomUUID()}`)
        .send(buildHabitBody({ identityId: bobsIdentity.id }))
        .expect(400);
      expect(errorBody(identity).details).toEqual([
        { path: 'identityId', issue: 'Unknown identity' },
      ]);

      const body = buildHabitBody();
      body.design.obvious = {
        ...body.design.obvious,
        habitStack: { afterHabitId: bobsHabit.id, anchor: 'Coffee' },
      } as typeof body.design.obvious;
      const stack = await as(alice).put(`/habits/${randomUUID()}`).send(body).expect(400);
      expect(errorBody(stack).details).toEqual([
        { path: 'design.obvious.habitStack.afterHabitId', issue: 'Unknown habit' },
      ]);
    });

    it('stacks a habit after another one of the user’s habits, but not after itself', async () => {
      const anchor = await createHabit(app, alice, breakHabitBody({ name: 'Coffee' }));
      const body = buildHabitBody();
      const withStack = (afterHabitId: string) => ({
        ...body,
        design: {
          ...body.design,
          obvious: { ...body.design.obvious, habitStack: { afterHabitId, anchor: 'Coffee' } },
        },
      });
      const stacked = await as(alice).put(`/habits/${randomUUID()}`).send(withStack(anchor.id));
      expect(stacked.status).toBe(201);
      expect(habitOf(stacked).design.obvious.habitStack).toEqual({
        afterHabitId: anchor.id,
        anchor: 'Coffee',
      });

      const id = randomUUID();
      const self = await as(alice).put(`/habits/${id}`).send(withStack(id)).expect(400);
      expect(errorBody(self).details?.[0]?.issue).toBe('A habit can’t be stacked on itself');
    });
  });

  describe('GET /habits', () => {
    it('lists in display order, optionally by status', async () => {
      const device = await registerUser(app);
      const run = await createHabit(app, device);
      const phone = await createHabit(app, device, breakHabitBody());
      await as(device).post(`/habits/${run.id}/pause`).send({ today: today() }).expect(200);

      expect(listOf(await as(device).get('/habits')).map((h) => h.id)).toEqual([run.id, phone.id]);
      expect(listOf(await as(device).get('/habits?status=paused')).map((h) => h.id)).toEqual([
        run.id,
      ]);
      const one = await as(device).get(`/habits/${phone.id}`).expect(200);
      expect(habitOf(one).id).toBe(phone.id);
    });
  });

  describe('PATCH /habits/:id (If-Match)', () => {
    it('changes the sent fields and bumps the version', async () => {
      const habit = await createHabit(app, alice);
      const res = await as(alice)
        .patch(`/habits/${habit.id}`, 1)
        .send({ today: today(), name: 'Evening run', icon: null, color: 'blue' })
        .expect(200);
      expect(habitOf(res)).toMatchObject({
        name: 'Evening run',
        icon: null,
        color: 'blue',
        version: 2,
      });
    });

    it('editing the schedule or measure keeps the past: it is added to the history from today', async () => {
      const started = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(30) }));
      const res = await as(alice)
        .patch(`/habits/${started.id}`, 1)
        .send({
          today: today(),
          schedule: { type: 'daily' },
          measure: { type: 'count', target: 3, unit: 'km' },
        })
        .expect(200);
      const habit = habitOf(res);
      expect(habit.schedule).toEqual({ type: 'daily' });
      expect(habit.scheduleHistory).toEqual([
        { from: daysAgo(30), schedule: { type: 'specificDays', days: [1, 3, 5] } },
        { from: today(), schedule: { type: 'daily' } },
      ]);
      expect(habit.levelHistory).toEqual([
        { date: daysAgo(30), level: 1, measure: { type: 'count', target: 2, unit: 'km' } },
        { date: today(), level: 1, measure: { type: 'count', target: 3, unit: 'km' } },
      ]);
      expect(habit.startDate).toBe(daysAgo(30));
    });

    it('validates the merged habit with the create rules', async () => {
      const habit = await createHabit(app, alice);
      const design = { ...habit.design, easy: { ...habit.design.easy, twoMinuteVersion: '' } };
      const res = await as(alice)
        .patch(`/habits/${habit.id}`, 1)
        .send({ today: today(), design })
        .expect(400);
      expect(errorBody(res)).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: MISSING_TWO_MINUTE_VERSION,
        details: [{ path: 'design.easy.twoMinuteVersion' }],
      });
    });

    it('the start date moves only before the habit starts', async () => {
      const future = await createHabit(
        app,
        alice,
        buildHabitBody({ startDate: addDays(today(), 3) }),
      );
      const moved = await as(alice)
        .patch(`/habits/${future.id}`, 1)
        .send({ today: today(), startDate: addDays(today(), 7) })
        .expect(200);
      expect(habitOf(moved).scheduleHistory).toEqual([
        { from: addDays(today(), 7), schedule: future.schedule },
      ]);

      const started = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(3) }));
      const res = await as(alice)
        .patch(`/habits/${started.id}`, 1)
        .send({ today: today(), startDate: today() })
        .expect(400);
      expect(errorBody(res).details).toEqual([
        { path: 'startDate', issue: 'The start date can’t change once the habit has started' },
      ]);
    });

    it('the kind can’t change (it is ignored)', async () => {
      const habit = await createHabit(app, alice);
      const res = await as(alice)
        .patch(`/habits/${habit.id}`, 1)
        .send({ today: today(), kind: 'break', name: 'Still build' })
        .expect(200);
      expect(habitOf(res)).toMatchObject({ kind: 'build', name: 'Still build' });
    });

    it('answers 409 VERSION_CONFLICT with the current habit when another device saved first', async () => {
      const habit = await createHabit(app, alice);
      await as(alice).patch(`/habits/${habit.id}`, 1).send({ today: today(), name: 'Phone' });

      const laptop = await as(alice)
        .patch(`/habits/${habit.id}`, 1)
        .send({ today: today(), name: 'Laptop' })
        .expect(409);
      expect(errorBody(laptop)).toMatchObject({
        code: 'VERSION_CONFLICT',
        message: 'This habit was changed on another device.',
        current: { id: habit.id, name: 'Phone', version: 2 },
      });
      expect(habitOf(await as(alice).get(`/habits/${habit.id}`)).name).toBe('Phone');

      // "Keep my changes": resend on top of the current version.
      const kept = await as(alice)
        .patch(`/habits/${habit.id}`, 2)
        .send({ today: today(), name: 'Laptop' })
        .expect(200);
      expect(habitOf(kept)).toMatchObject({ name: 'Laptop', version: 3 });
    });

    it('needs If-Match', async () => {
      const habit = await createHabit(app, alice);
      const res = await as(alice).patch(`/habits/${habit.id}`).send({ today: today(), name: 'x' });
      expect(res.status).toBe(428);
    });

    it('needs a plausible today', async () => {
      const habit = await createHabit(app, alice);
      const res = await as(alice)
        .patch(`/habits/${habit.id}`, 1)
        .send({ today: addDays(today(), 3), name: 'x' })
        .expect(400);
      expect(errorBody(res).details).toEqual([
        { path: 'today', issue: 'today can’t be in the future' },
      ]);
    });

    it('an unchanged patch doesn’t bump the version', async () => {
      const habit = await createHabit(app, alice);
      const res = await as(alice)
        .patch(`/habits/${habit.id}`, 1)
        .send({ today: today(), name: habit.name })
        .expect(200);
      expect(habitOf(res).version).toBe(1);
    });

    it('refuses to edit an archived habit (archive wins)', async () => {
      const habit = await createHabit(app, alice);
      await as(alice).post(`/habits/${habit.id}/archive`).send({ today: today() }).expect(200);
      const res = await as(alice)
        .patch(`/habits/${habit.id}`, 2)
        .send({ today: today(), name: 'x' })
        .expect(409);
      expect(errorBody(res)).toMatchObject({ code: 'ARCHIVED', current: { status: 'archived' } });
    });
  });

  describe('POST /habits/:id/pause · resume · archive · restore', () => {
    it('pausing opens a pause period, resuming closes it the day before', async () => {
      const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
      const paused = await as(alice)
        .post(`/habits/${habit.id}/pause`)
        .send({ today: daysAgo(5) })
        .expect(200);
      expect(habitOf(paused)).toMatchObject({
        status: 'paused',
        pausePeriods: [{ from: daysAgo(5) }],
        version: 2,
      });

      const resumed = await as(alice)
        .post(`/habits/${habit.id}/resume`)
        .send({ today: today() })
        .expect(200);
      expect(habitOf(resumed)).toMatchObject({
        status: 'active',
        pausePeriods: [{ from: daysAgo(5), to: daysAgo(1) }],
        version: 3,
      });
    });

    it('is idempotent: repeating an action changes nothing', async () => {
      const habit = await createHabit(app, alice);
      await as(alice).post(`/habits/${habit.id}/pause`).send({ today: today() }).expect(200);
      const again = await as(alice).post(`/habits/${habit.id}/pause`).send({ today: today() });
      expect(habitOf(again)).toMatchObject({ status: 'paused', version: 2 });
    });

    it('archives (counted as paused) and restores', async () => {
      const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
      const archived = await as(alice)
        .post(`/habits/${habit.id}/archive`)
        .send({ today: daysAgo(4) })
        .expect(200);
      expect(habitOf(archived)).toMatchObject({
        status: 'archived',
        pausePeriods: [{ from: daysAgo(4) }],
      });
      expect(listOf(await as(alice).get('/habits?status=active')).map((h) => h.id)).not.toContain(
        habit.id,
      );

      const restored = await as(alice)
        .post(`/habits/${habit.id}/restore`)
        .send({ today: today() })
        .expect(200);
      expect(habitOf(restored)).toMatchObject({
        status: 'active',
        pausePeriods: [{ from: daysAgo(4), to: daysAgo(1) }],
      });
    });

    it('an archived habit can’t be resumed, only restored', async () => {
      const habit = await createHabit(app, alice);
      await as(alice).post(`/habits/${habit.id}/pause`).send({ today: today() });
      await as(alice).post(`/habits/${habit.id}/archive`).send({ today: today() });
      const res = await as(alice)
        .post(`/habits/${habit.id}/resume`)
        .send({ today: today() })
        .expect(409);
      expect(errorBody(res).code).toBe('ARCHIVED');
    });

    it('validates the action and the body', async () => {
      const habit = await createHabit(app, alice);
      await as(alice).post(`/habits/${habit.id}/delete`).send({ today: today() }).expect(400);
      await as(alice).post(`/habits/${habit.id}/pause`).send({}).expect(400);
    });
  });

  describe('PUT /habits/order', () => {
    it('reorders the listed habits within their positions, without bumping versions', async () => {
      const device = await registerUser(app);
      const a = await createHabit(app, device, buildHabitBody({ name: 'A' }));
      await createHabit(app, device, buildHabitBody({ name: 'B' }));
      const c = await createHabit(app, device, buildHabitBody({ name: 'C' }));

      const res = await as(device)
        .put('/habits/order')
        .send({ ids: [c.id, a.id] })
        .expect(200);
      expect(listOf(res).map((habit) => habit.name)).toEqual(['C', 'B', 'A']);
      expect(listOf(res).map((habit) => habit.version)).toEqual([1, 1, 1]);
    });

    it('validates the list', async () => {
      const habit = await createHabit(app, alice);
      await as(alice)
        .put('/habits/order')
        .send({ ids: [habit.id, habit.id] })
        .expect(400);
      await as(alice).put('/habits/order').send({ ids: [] }).expect(400);
    });
  });

  describe('user isolation', () => {
    it('another user gets 404 for every habit endpoint, and nothing changes', async () => {
      const habit = await createHabit(app, alice, buildHabitBody({ name: 'Alice’s habit' }));
      const bob = await registerUser(app);
      const bobsOwn = await createHabit(app, bob);

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.get(`${API}/habits/${habit.id}`),
          (h) => h.put(`${API}/habits/${habit.id}`).send(buildHabitBody({ name: 'Bob’s now' })),
          (h) =>
            h
              .patch(`${API}/habits/${habit.id}`)
              .set('If-Match', '1')
              .send({ today: today(), name: 'x' }),
          ...(['pause', 'resume', 'archive', 'restore'] as const).map(
            (action) => (h: request.Agent) =>
              h.post(`${API}/habits/${habit.id}/${action}`).send({ today: today() }),
          ),
          (h) => h.put(`${API}/habits/order`).send({ ids: [bobsOwn.id, habit.id] }),
        ],
        ownerStillSees: async () => {
          const res = await as(alice).get(`/habits/${habit.id}`).expect(200);
          expect(res.body).toEqual(habit);
        },
      });

      expect(listOf(await as(bob).get('/habits')).map((h) => h.id)).toEqual([bobsOwn.id]);
    });
  });

  describe('account deletion', () => {
    it('deletes the user’s identities and habits', async () => {
      const device = await registerUser(app);
      await createIdentity(app, device);
      await createHabit(app, device);
      await http()
        .delete(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ password: device.password })
        .expect(204);

      const prisma = app.get(PrismaService);
      expect(await prisma.habit.count({ where: { userId: device.userId } })).toBe(0);
      expect(await prisma.identity.count({ where: { userId: device.userId } })).toBe(0);
    });
  });
});
