import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type ObstaclePlan,
  ObstaclePlanListResponseSchema,
  ObstaclePlanSchema,
  type SlipUp,
  SlipUpListResponseSchema,
  SlipUpSchema,
} from '@habit/shared';
import request from 'supertest';
import { API, bearer, type TestDevice } from './auth.js';
import { today } from './designer.js';

/** A valid if-then plan body (`PUT /plans/:id`). */
export const planBody = (habitId: string, overrides: Record<string, unknown> = {}) => ({
  habitId,
  category: 'time',
  ifTrigger: 'I’m running late in the morning',
  thenResponse: 'do the 2-minute version at lunch',
  ...overrides,
});

/** `PUT /plans/:id`, expecting 201. */
export async function createPlan(
  app: NestExpressApplication,
  device: TestDevice,
  habitId: string,
  overrides: Record<string, unknown> = {},
): Promise<ObstaclePlan> {
  const res = await request(app.getHttpServer())
    .put(`${API}/plans/${randomUUID()}`)
    .set('Authorization', bearer(device))
    .send(planBody(habitId, overrides))
    .expect(201);
  return ObstaclePlanSchema.parse(res.body);
}

/** `GET /plans?…`, expecting 200. */
export async function listPlans(
  app: NestExpressApplication,
  device: TestDevice,
  query = '',
): Promise<ObstaclePlan[]> {
  const res = await request(app.getHttpServer())
    .get(`${API}/plans${query}`)
    .set('Authorization', bearer(device))
    .expect(200);
  return ObstaclePlanListResponseSchema.parse(res.body).items;
}

/** A valid slip-up body (`PUT /slip-ups/:id`): today, no plan. */
export const slipBody = (habitId: string, overrides: Record<string, unknown> = {}) => ({
  habitId,
  date: today(),
  category: 'energy',
  whatHappened: 'Exhausted after work',
  recoveryAction: 'Tomorrow: put on running shoes at 7:00 in the park',
  ...overrides,
});

/** `PUT /slip-ups/:id`, expecting 201. */
export async function logSlip(
  app: NestExpressApplication,
  device: TestDevice,
  habitId: string,
  overrides: Record<string, unknown> = {},
  id: string = randomUUID(),
): Promise<SlipUp> {
  const res = await request(app.getHttpServer())
    .put(`${API}/slip-ups/${id}`)
    .set('Authorization', bearer(device))
    .send(slipBody(habitId, overrides))
    .expect(201);
  return SlipUpSchema.parse(res.body);
}

/** `GET /slip-ups?…`, expecting 200. */
export async function listSlipUps(
  app: NestExpressApplication,
  device: TestDevice,
  query = '',
): Promise<SlipUp[]> {
  const res = await request(app.getHttpServer())
    .get(`${API}/slip-ups${query}`)
    .set('Authorization', bearer(device))
    .expect(200);
  return SlipUpListResponseSchema.parse(res.body).items;
}
