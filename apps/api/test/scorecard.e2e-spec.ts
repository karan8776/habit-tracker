import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiErrorBodySchema,
  SCORECARD_MAX_ITEMS,
  ScorecardItemSchema,
  ScorecardListResponseSchema,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

describe('Scorecard', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  let bob: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    patch: (path: string) => http().patch(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
  });
  const add = async (
    device: TestDevice,
    body: object = { behavior: 'Check my phone', rating: 'negative' },
  ) => {
    const id = randomUUID();
    await as(device).put(`/scorecard/${id}`).send(body).expect(201);
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
    bob = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires an access token', async () => {
    await http().get(`${API}/scorecard`).expect(401);
  });

  describe('PUT /scorecard/:id', () => {
    it('adds a behaviour with the client’s id', async () => {
      const id = randomUUID();
      const res = await as(alice)
        .put(`/scorecard/${id}`)
        .send({ behavior: '  Drink a glass of water ', timeOfDay: '07:00', rating: 'positive' })
        .expect(201);
      expect(ScorecardItemSchema.strict().parse(res.body)).toMatchObject({
        id,
        behavior: 'Drink a glass of water',
        timeOfDay: '07:00',
        rating: 'positive',
      });
    });

    it('is idempotent: repeating it returns the existing item (200) unchanged', async () => {
      const id = await add(alice);
      const res = await as(alice)
        .put(`/scorecard/${id}`)
        .send({ behavior: 'Something else', rating: 'positive' })
        .expect(200);
      expect(res.body).toMatchObject({ behavior: 'Check my phone', rating: 'negative' });
    });

    it('refuses an invalid body', async () => {
      const res = await as(alice)
        .put(`/scorecard/${randomUUID()}`)
        .send({ behavior: '', timeOfDay: '7am', rating: 'meh' })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });

    it('holds a limited number of behaviours', async () => {
      const carol = await registerUser(app);
      for (let i = 0; i < SCORECARD_MAX_ITEMS; i++) {
        await as(carol)
          .put(`/scorecard/${randomUUID()}`)
          .send({ behavior: `Item ${i}`, rating: 'neutral' })
          .expect(201);
      }
      const res = await as(carol)
        .put(`/scorecard/${randomUUID()}`)
        .send({ behavior: 'One too many', rating: 'neutral' })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });
  });

  describe('GET /scorecard', () => {
    it('lists only the caller’s items, oldest first', async () => {
      const dave = await registerUser(app);
      const first = await add(dave, { behavior: 'First', rating: 'positive' });
      const second = await add(dave, { behavior: 'Second', rating: 'neutral' });
      await add(alice);
      const res = await as(dave).get('/scorecard').expect(200);
      const { items } = ScorecardListResponseSchema.strict().parse(res.body);
      expect(items.map((item) => item.id)).toEqual([first, second]);
    });
  });

  describe('PATCH /scorecard/:id', () => {
    it('changes the rating and clears the time', async () => {
      const id = await add(alice, { behavior: 'Snooze', timeOfDay: '06:30', rating: 'negative' });
      const res = await as(alice)
        .patch(`/scorecard/${id}`)
        .send({ rating: 'neutral', timeOfDay: null })
        .expect(200);
      expect(res.body).toMatchObject({ behavior: 'Snooze', rating: 'neutral', timeOfDay: null });
    });

    it('refuses an empty change', async () => {
      const id = await add(alice);
      await as(alice).patch(`/scorecard/${id}`).send({}).expect(400);
    });
  });

  describe('DELETE /scorecard/:id', () => {
    it('removes the item, and a repeat is a 404', async () => {
      const id = await add(alice);
      await as(alice).delete(`/scorecard/${id}`).expect(204);
      const res = await as(alice).delete(`/scorecard/${id}`).expect(404);
      expect(errorBody(res).code).toBe('NOT_FOUND');
    });
  });

  it('keeps users apart (404 for another user’s item)', async () => {
    const id = await add(alice);
    await expectUserIsolation(app, {
      intruder: bob,
      requests: [
        (h) => h.patch(`${API}/scorecard/${id}`).send({ rating: 'positive' }),
        (h) => h.delete(`${API}/scorecard/${id}`),
      ],
      ownerStillSees: async () => {
        const res = await as(alice).get('/scorecard').expect(200);
        const item = ScorecardListResponseSchema.parse(res.body).items.find((i) => i.id === id);
        expect(item?.rating).toBe('negative');
        const bobs = ScorecardListResponseSchema.parse(
          (await as(bob).get('/scorecard').expect(200)).body,
        );
        expect(bobs.items.find((i) => i.id === id)).toBeUndefined();
      },
    });
  });

  it('a PUT with another user’s id is a 404, never a leak or an overwrite', async () => {
    const id = await add(alice);
    const res = await as(bob)
      .put(`/scorecard/${id}`)
      .send({ behavior: 'Mine now', rating: 'positive' });
    expect(res.status).toBe(404);
  });
});
