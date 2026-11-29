import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema, ObstaclePlanSchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { breakHabitBody, createHabit, today } from './helpers/designer.js';
import { createPlan, listPlans, planBody } from './helpers/slip-ups.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

describe('If-then plans', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    patch: (path: string) => http().patch(`${API}${path}`).set('Authorization', bearer(device)),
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

  describe('PUT /plans/:id (create)', () => {
    it('creates a plan (201) and lists it for the habit; a retry returns it unchanged (200)', async () => {
      const habit = await createHabit(app, alice);
      const id = randomUUID();
      const res = await as(alice)
        .put(`/plans/${id}`)
        .send(planBody(habit.id, { ifTrigger: '  If it rains ' }))
        .expect(201);
      const plan = ObstaclePlanSchema.strict().parse(res.body);
      expect(plan).toMatchObject({
        id,
        habitId: habit.id,
        category: 'time',
        ifTrigger: 'If it rains',
        timesUsed: 0,
        active: true,
        version: 1,
      });

      const retry = await as(alice)
        .put(`/plans/${id}`)
        .send(planBody(habit.id, { ifTrigger: 'Something else' }))
        .expect(200);
      expect(retry.body).toEqual(plan);

      const forHabit = await as(alice).get(`/habits/${habit.id}/plans`).expect(200);
      expect(forHabit.body).toEqual({ items: [plan] });
      expect(await listPlans(app, alice, `?habitId=${habit.id}`)).toEqual([plan]);
      expect((await listPlans(app, alice)).map((p) => p.id)).toContain(id);
    });

    it.each([
      ['an unknown category', { category: 'weather' }, 'category'],
      ['an empty “if”', { ifTrigger: '  ' }, 'ifTrigger'],
      ['a “then” that is too long', { thenResponse: 'x'.repeat(201) }, 'thenResponse'],
    ])('rejects %s', async (_label, overrides, path) => {
      const habit = await createHabit(app, alice);
      const res = await as(alice)
        .put(`/plans/${randomUUID()}`)
        .send(planBody(habit.id, overrides))
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
      expect(errorBody(res).details?.[0]?.path).toBe(path);
    });

    it('a habit that isn’t the user’s is 404; an archived one is 409 ARCHIVED', async () => {
      await as(alice).put(`/plans/${randomUUID()}`).send(planBody(randomUUID())).expect(404);
      const habit = await createHabit(app, alice);
      await as(alice).post(`/habits/${habit.id}/archive`).send({ today: today() }).expect(200);
      const res = await as(alice)
        .put(`/plans/${randomUUID()}`)
        .send(planBody(habit.id))
        .expect(409);
      expect(errorBody(res)).toMatchObject({ code: 'ARCHIVED', current: { id: habit.id } });
    });
  });

  describe('PATCH /plans/:id (If-Match)', () => {
    it('edits and disables a plan; the version goes up', async () => {
      const habit = await createHabit(app, alice);
      const plan = await createPlan(app, alice, habit.id);
      const edited = await as(alice)
        .patch(`/plans/${plan.id}`)
        .set('If-Match', '1')
        .send({ thenResponse: 'walk for 5 minutes at lunch', category: 'energy' })
        .expect(200);
      expect(edited.body).toMatchObject({
        thenResponse: 'walk for 5 minutes at lunch',
        category: 'energy',
        version: 2,
      });
      const disabled = await as(alice)
        .patch(`/plans/${plan.id}`)
        .set('If-Match', '"2"')
        .send({ active: false })
        .expect(200);
      expect(disabled.body).toMatchObject({ active: false, version: 3 });
      // A disabled plan is still listed (it can be enabled again).
      expect((await listPlans(app, alice, `?habitId=${habit.id}`))[0]).toMatchObject({
        active: false,
      });
    });

    it('a stale version is 409 VERSION_CONFLICT with `current`; no If-Match is 428', async () => {
      const habit = await createHabit(app, alice);
      const plan = await createPlan(app, alice, habit.id);
      await as(alice).patch(`/plans/${plan.id}`).set('If-Match', '1').send({ active: false });
      const res = await as(alice)
        .patch(`/plans/${plan.id}`)
        .set('If-Match', '1')
        .send({ ifTrigger: 'From the other device' })
        .expect(409);
      expect(errorBody(res)).toMatchObject({
        code: 'VERSION_CONFLICT',
        current: { id: plan.id, version: 2, active: false },
      });
      await as(alice).patch(`/plans/${plan.id}`).send({ active: true }).expect(428);
      await as(alice).patch(`/plans/${plan.id}`).set('If-Match', '2').send({}).expect(400);
    });

    it('an archived habit’s plans can’t change (409 ARCHIVED)', async () => {
      const habit = await createHabit(app, alice);
      const plan = await createPlan(app, alice, habit.id);
      await as(alice).post(`/habits/${habit.id}/archive`).send({ today: today() }).expect(200);
      await as(alice)
        .patch(`/plans/${plan.id}`)
        .set('If-Match', '1')
        .send({ active: false })
        .expect(409);
      await as(alice).delete(`/plans/${plan.id}`).expect(409);
    });
  });

  describe('DELETE /plans/:id', () => {
    it('removes the plan from the lists (idempotent); it can’t be edited any more', async () => {
      const habit = await createHabit(app, alice, breakHabitBody());
      const plan = await createPlan(app, alice, habit.id, { category: 'emotional' });
      await as(alice).delete(`/plans/${plan.id}`).expect(204);
      await as(alice).delete(`/plans/${plan.id}`).expect(204);
      expect(await listPlans(app, alice, `?habitId=${habit.id}`)).toEqual([]);
      const res = await as(alice)
        .patch(`/plans/${plan.id}`)
        .set('If-Match', '2')
        .send({ active: false })
        .expect(404);
      expect(errorBody(res).message).toBe('This if-then plan was deleted.');
      // A late retry of the create doesn't bring it back.
      await as(alice).put(`/plans/${plan.id}`).send(planBody(habit.id)).expect(404);
      await as(alice).delete(`/plans/${randomUUID()}`).expect(404);
    });
  });

  describe('user isolation', () => {
    it('another user gets 404 for every plan endpoint, and nothing changes', async () => {
      const habit = await createHabit(app, alice);
      const plan = await createPlan(app, alice, habit.id);
      const bob = await registerUser(app);
      const bobsHabit = await createHabit(app, bob);

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.get(`${API}/habits/${habit.id}/plans`),
          (h) => h.get(`${API}/plans?habitId=${habit.id}`),
          (h) => h.put(`${API}/plans/${randomUUID()}`).send(planBody(habit.id)),
          // Alice's plan id, on Bob's own habit: never revealed.
          (h) => h.put(`${API}/plans/${plan.id}`).send(planBody(bobsHabit.id)),
          (h) => h.patch(`${API}/plans/${plan.id}`).set('If-Match', '1').send({ active: false }),
          (h) => h.delete(`${API}/plans/${plan.id}`),
        ],
        ownerStillSees: async () => {
          expect(await listPlans(app, alice, `?habitId=${habit.id}`)).toEqual([plan]);
        },
      });
      expect(await listPlans(app, bob)).toEqual([]);
    });
  });

  describe('account deletion', () => {
    it('deletes the user’s plans', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device);
      await createPlan(app, device, habit.id);
      await http()
        .delete(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ password: device.password })
        .expect(204);
      const prisma = app.get(PrismaService);
      expect(await prisma.obstaclePlan.count({ where: { userId: device.userId } })).toBe(0);
    });
  });
});
