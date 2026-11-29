import type { NestExpressApplication } from '@nestjs/platform-express';
import { EntryListResponseSchema, type HabitEntry, HabitEntrySchema } from '@habit/shared';
import request from 'supertest';
import { API, bearer, type TestDevice } from './auth.js';

/** `PUT /habits/:habitId/entries/:date`, expecting 200. */
export async function checkIn(
  app: NestExpressApplication,
  device: TestDevice,
  habitId: string,
  date: string,
  body: Record<string, unknown> = { status: 'done' },
): Promise<HabitEntry> {
  const res = await request(app.getHttpServer())
    .put(`${API}/habits/${habitId}/entries/${date}`)
    .set('Authorization', bearer(device))
    .send(body)
    .expect(200);
  return HabitEntrySchema.parse(res.body);
}

/** `GET /entries?…`, expecting 200. */
export async function listEntries(
  app: NestExpressApplication,
  device: TestDevice,
  query = '',
): Promise<HabitEntry[]> {
  const res = await request(app.getHttpServer())
    .get(`${API}/entries${query}`)
    .set('Authorization', bearer(device))
    .expect(200);
  return EntryListResponseSchema.parse(res.body).items;
}
