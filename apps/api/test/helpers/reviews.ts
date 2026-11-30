import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type ReviewListResponse,
  ReviewListResponseSchema,
  type ReviewPreview,
  ReviewPreviewSchema,
  type WeeklyReview,
  WeeklyReviewSchema,
} from '@habit/shared';
import request, { type Test } from 'supertest';
import { API, bearer, type TestDevice } from './auth.js';

/** `GET /reviews/:weekStart/preview`, expecting 200. */
export async function previewReview(
  app: NestExpressApplication,
  device: TestDevice,
  weekStart: string,
): Promise<ReviewPreview> {
  const res = await request(app.getHttpServer())
    .get(`${API}/reviews/${weekStart}/preview`)
    .set('Authorization', bearer(device))
    .expect(200);
  return ReviewPreviewSchema.parse(res.body);
}

/** `GET /reviews/:weekStart`, expecting 200. */
export async function getReview(
  app: NestExpressApplication,
  device: TestDevice,
  weekStart: string,
): Promise<WeeklyReview> {
  const res = await request(app.getHttpServer())
    .get(`${API}/reviews/${weekStart}`)
    .set('Authorization', bearer(device))
    .expect(200);
  return WeeklyReviewSchema.parse(res.body);
}

/** `GET /reviews?…`, expecting 200. */
export async function listReviews(
  app: NestExpressApplication,
  device: TestDevice,
  query = '',
): Promise<ReviewListResponse> {
  const res = await request(app.getHttpServer())
    .get(`${API}/reviews${query}`)
    .set('Authorization', bearer(device))
    .expect(200);
  return ReviewListResponseSchema.parse(res.body);
}

/** `PUT /reviews/:weekStart`. Does not assert the status: callers check the version/conflict cases. */
export function putDraft(
  app: NestExpressApplication,
  device: TestDevice,
  weekStart: string,
  body: Record<string, unknown> = {},
  ifMatch?: number,
): Test {
  const req = request(app.getHttpServer())
    .put(`${API}/reviews/${weekStart}`)
    .set('Authorization', bearer(device));
  if (ifMatch !== undefined) req.set('If-Match', String(ifMatch));
  return req.send(body);
}

/** `POST /reviews/:weekStart/complete`. Does not assert the status. */
export function completeReview(
  app: NestExpressApplication,
  device: TestDevice,
  weekStart: string,
  body: Record<string, unknown>,
  ifMatch: number,
): Test {
  return request(app.getHttpServer())
    .post(`${API}/reviews/${weekStart}/complete`)
    .set('Authorization', bearer(device))
    .set('If-Match', String(ifMatch))
    .send(body);
}

/** Saves a draft (asserting 201 the first time, 200 after) and returns its version. */
export async function saveDraft(
  app: NestExpressApplication,
  device: TestDevice,
  weekStart: string,
  body: Record<string, unknown> = {},
  ifMatch?: number,
): Promise<WeeklyReview> {
  const res = await putDraft(app, device, weekStart, body, ifMatch).expect(
    ifMatch === undefined ? 201 : 200,
  );
  return WeeklyReviewSchema.parse(res.body);
}
