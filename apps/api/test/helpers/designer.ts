import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  addDays,
  type Habit,
  HabitSchema,
  type Identity,
  IdentitySchema,
  toLocalDate,
} from '@habit/shared';
import request from 'supertest';
import { API, bearer, type TestDevice } from './auth.js';

/** "Today" as a device in UTC would send it. */
export const today = () => toLocalDate(new Date(), 'UTC');
export const daysAgo = (days: number) => addDays(today(), -days);

/** A valid build habit body (`PUT /habits/:id`). */
export function buildHabitBody(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'build',
    name: 'Morning run',
    icon: '🏃',
    color: 'teal',
    design: {
      obvious: {
        implementationIntention: { behavior: 'run 2 km', time: '07:00', location: 'the park' },
        environmentCue: 'Shoes by the door',
      },
      attractive: { temptationBundle: 'Podcast only while running' },
      easy: { twoMinuteVersion: 'Put on running shoes', frictionReducers: ['Clothes out'] },
      satisfying: { immediateReward: 'Smoothie' },
    },
    schedule: { type: 'specificDays', days: [1, 3, 5] },
    measure: { type: 'count', target: 2, unit: 'km' },
    startDate: today(),
    ...overrides,
  };
}

/** A valid break habit body. */
export function breakHabitBody(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'break',
    name: 'No phone in bed',
    design: { obvious: { environmentCue: 'Charge it in the kitchen' } },
    schedule: { type: 'daily' },
    measure: { type: 'check' },
    startDate: today(),
    ...overrides,
  };
}

export async function createIdentity(
  app: NestExpressApplication,
  device: TestDevice,
  body: Record<string, unknown> = { statement: 'I am a runner' },
): Promise<Identity> {
  const res = await request(app.getHttpServer())
    .put(`${API}/identities/${randomUUID()}`)
    .set('Authorization', bearer(device))
    .send(body)
    .expect(201);
  return IdentitySchema.parse(res.body);
}

export async function createHabit(
  app: NestExpressApplication,
  device: TestDevice,
  body: Record<string, unknown> = buildHabitBody(),
): Promise<Habit> {
  const res = await request(app.getHttpServer())
    .put(`${API}/habits/${randomUUID()}`)
    .set('Authorization', bearer(device))
    .send(body)
    .expect(201);
  return HabitSchema.parse(res.body);
}
