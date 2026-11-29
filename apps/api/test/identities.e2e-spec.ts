import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema, IdentityListResponseSchema, IdentitySchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { createIdentity } from './helpers/designer.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

describe('Identities', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    patch: (path: string) => http().patch(`${API}${path}`).set('Authorization', bearer(device)),
    post: (path: string) => http().post(`${API}${path}`).set('Authorization', bearer(device)),
  });

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('PUT /identities/:id (idempotent create)', () => {
    it('creates an identity with the client’s id', async () => {
      const id = randomUUID();
      const res = await as(alice)
        .put(`/identities/${id}`)
        .send({ statement: '  I am a runner ', why: 'To feel strong', goal: '' })
        .expect(201);
      expect(IdentitySchema.strict().parse(res.body)).toMatchObject({
        id,
        statement: 'I am a runner',
        why: 'To feel strong',
        goal: null,
        status: 'active',
        version: 1,
      });
    });

    it('repeating it (an offline retry) returns the same identity, unchanged', async () => {
      const id = randomUUID();
      const first = await as(alice).put(`/identities/${id}`).send({ statement: 'I read' });
      const retry = await as(alice)
        .put(`/identities/${id}`)
        .send({ statement: 'Something else' })
        .expect(200);
      expect(retry.body).toEqual(first.body);

      const list = await as(alice).get('/identities').expect(200);
      expect(
        IdentityListResponseSchema.parse(list.body).items.filter((item) => item.id === id),
      ).toHaveLength(1);
    });

    it('validates the body and the id', async () => {
      const empty = await as(alice).put(`/identities/${randomUUID()}`).send({ statement: ' ' });
      expect(empty.status).toBe(400);
      expect(errorBody(empty)).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: [{ path: 'statement' }],
      });
      await as(alice).put('/identities/not-a-uuid').send({ statement: 'I run' }).expect(400);
    });

    it('needs a signed-in user', async () => {
      await http().put(`${API}/identities/${randomUUID()}`).send({ statement: 'x' }).expect(401);
    });
  });

  describe('GET /identities', () => {
    it('lists the user’s identities oldest first, optionally by status', async () => {
      const device = await registerUser(app);
      const first = await createIdentity(app, device, { statement: 'I am a reader' });
      const second = await createIdentity(app, device, { statement: 'I am calm' });
      await as(device).post(`/identities/${second.id}/archive`).expect(200);

      const all = await as(device).get('/identities').expect(200);
      expect(IdentityListResponseSchema.parse(all.body).items.map((i) => i.id)).toEqual([
        first.id,
        second.id,
      ]);
      const active = await as(device).get('/identities?status=active').expect(200);
      expect(IdentityListResponseSchema.parse(active.body).items.map((i) => i.id)).toEqual([
        first.id,
      ]);
      await as(device).get('/identities?status=deleted').expect(400);
    });
  });

  describe('PATCH /identities/:id (If-Match)', () => {
    it('changes only the sent fields and bumps the version', async () => {
      const identity = await createIdentity(app, alice, { statement: 'I run', why: 'Health' });
      const res = await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', '1')
        .send({ statement: 'I am a runner', goal: '10K in March' })
        .expect(200);
      expect(res.body).toMatchObject({
        statement: 'I am a runner',
        why: 'Health',
        goal: '10K in March',
        version: 2,
      });

      const cleared = await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', '"2"')
        .send({ why: null })
        .expect(200);
      expect(cleared.body).toMatchObject({ why: null, version: 3 });
    });

    it('answers 409 VERSION_CONFLICT with the current identity when it changed elsewhere', async () => {
      const identity = await createIdentity(app, alice);
      await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', '1')
        .send({ statement: 'Phone edit' })
        .expect(200);

      const laptop = await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', '1')
        .send({ statement: 'Laptop edit' })
        .expect(409);
      expect(errorBody(laptop)).toMatchObject({
        code: 'VERSION_CONFLICT',
        current: { id: identity.id, statement: 'Phone edit', version: 2 },
      });
    });

    it('needs If-Match (428) holding a version (400)', async () => {
      const identity = await createIdentity(app, alice);
      const missing = await as(alice)
        .patch(`/identities/${identity.id}`)
        .send({ statement: 'x' })
        .expect(428);
      expect(errorBody(missing).code).toBe('PRECONDITION_REQUIRED');
      await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', 'abc')
        .send({ statement: 'x' })
        .expect(400);
    });

    it('validates the patch', async () => {
      const identity = await createIdentity(app, alice);
      const res = await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', '1')
        .send({})
        .expect(400);
      expect(errorBody(res)).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Nothing to update',
      });
    });

    it('refuses to edit an archived identity (archive wins)', async () => {
      const identity = await createIdentity(app, alice);
      await as(alice).post(`/identities/${identity.id}/archive`).expect(200);
      const res = await as(alice)
        .patch(`/identities/${identity.id}`)
        .set('If-Match', '2')
        .send({ statement: 'x' })
        .expect(409);
      expect(errorBody(res)).toMatchObject({ code: 'ARCHIVED', current: { status: 'archived' } });
    });
  });

  describe('POST /identities/:id/archive · /restore', () => {
    it('archives and restores, idempotently', async () => {
      const identity = await createIdentity(app, alice);
      const archived = await as(alice).post(`/identities/${identity.id}/archive`).expect(200);
      expect(archived.body).toMatchObject({ status: 'archived', version: 2 });
      const again = await as(alice).post(`/identities/${identity.id}/archive`).expect(200);
      expect(again.body).toMatchObject({ status: 'archived', version: 2 });

      const restored = await as(alice).post(`/identities/${identity.id}/restore`).expect(200);
      expect(restored.body).toMatchObject({ status: 'active', version: 3 });
    });
  });

  describe('user isolation', () => {
    it('another user gets 404 for every identity endpoint, and nothing changes', async () => {
      const identity = await createIdentity(app, alice, { statement: 'Alice’s identity' });
      const bob = await registerUser(app);

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.get(`${API}/identities/${identity.id}`),
          (h) => h.put(`${API}/identities/${identity.id}`).send({ statement: 'Bob’s now' }),
          (h) =>
            h
              .patch(`${API}/identities/${identity.id}`)
              .set('If-Match', '1')
              .send({ statement: 'x' }),
          (h) => h.post(`${API}/identities/${identity.id}/archive`),
          (h) => h.post(`${API}/identities/${identity.id}/restore`),
        ],
        ownerStillSees: async () => {
          const res = await as(alice).get(`/identities/${identity.id}`).expect(200);
          expect(res.body).toEqual(identity);
        },
      });

      const bobs = await as(bob).get('/identities').expect(200);
      expect(IdentityListResponseSchema.parse(bobs.body).items).toEqual([]);
    });
  });
});
