import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema, ContractListResponseSchema, HabitContractSchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { buildHabitBody, createHabit } from './helpers/designer.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;
const contract = { commitment: 'Run three times a week', consequence: 'Donate $20' };

describe('Habit contracts', () => {
  let app: NestExpressApplication;
  let alice: TestDevice;
  let bob: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
  });
  const newHabit = async (device: TestDevice) =>
    (await createHabit(app, device, buildHabitBody())).id;

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
    bob = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires an access token', async () => {
    await http().get(`${API}/contracts`).expect(401);
    await http().put(`${API}/habits/${randomUUID()}/contract`).send(contract).expect(401);
  });

  describe('PUT /habits/:habitId/contract', () => {
    it('writes the contract (201), unsigned by default, with the partner trimmed', async () => {
      const habitId = await newHabit(alice);
      const res = await as(alice)
        .put(`/habits/${habitId}/contract`)
        .send({ ...contract, partnerName: ' Sam ' })
        .expect(201);
      expect(HabitContractSchema.strict().parse(res.body)).toMatchObject({
        habitId,
        ...contract,
        partnerName: 'Sam',
        signedAt: null,
      });
    });

    it('replaces it (200), and signing stamps the date once', async () => {
      const habitId = await newHabit(alice);
      await as(alice).put(`/habits/${habitId}/contract`).send(contract).expect(201);

      const signed = await as(alice)
        .put(`/habits/${habitId}/contract`)
        .send({ ...contract, consequence: 'Donate $50', signed: true })
        .expect(200);
      expect(signed.body.consequence).toBe('Donate $50');
      expect(signed.body.signedAt).toEqual(expect.any(String));

      // Editing a signed contract (and keeping it signed) keeps the original date.
      const edited = await as(alice)
        .put(`/habits/${habitId}/contract`)
        .send({ ...contract, partnerName: 'Sam', signed: true })
        .expect(200);
      expect(edited.body.signedAt).toBe(signed.body.signedAt);

      const unsigned = await as(alice)
        .put(`/habits/${habitId}/contract`)
        .send({ ...contract, signed: false })
        .expect(200);
      expect(unsigned.body.signedAt).toBeNull();
      expect(unsigned.body.partnerName).toBeNull();
    });

    it('refuses an empty commitment or consequence, and too much text (400)', async () => {
      const habitId = await newHabit(alice);
      const res = await as(alice)
        .put(`/habits/${habitId}/contract`)
        .send({ commitment: ' ', consequence: 'x'.repeat(301) })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });

    it('answers 404 for a habit that does not exist', async () => {
      const res = await as(alice)
        .put(`/habits/${randomUUID()}/contract`)
        .send(contract)
        .expect(404);
      expect(errorBody(res).code).toBe('NOT_FOUND');
    });
  });

  describe('GET', () => {
    it('reads one habit’s contract, and 404s for a habit with none', async () => {
      const withContract = await newHabit(alice);
      const without = await newHabit(alice);
      await as(alice).put(`/habits/${withContract}/contract`).send(contract).expect(201);

      const res = await as(alice).get(`/habits/${withContract}/contract`).expect(200);
      expect(res.body).toMatchObject({ habitId: withContract, ...contract });
      await as(alice).get(`/habits/${without}/contract`).expect(404);
    });

    it('lists only the caller’s contracts', async () => {
      const carol = await registerUser(app);
      const mine = await newHabit(carol);
      const bobs = await newHabit(bob);
      await as(carol).put(`/habits/${mine}/contract`).send(contract).expect(201);
      await as(bob).put(`/habits/${bobs}/contract`).send(contract).expect(201);

      const res = await as(carol).get('/contracts').expect(200);
      const list = ContractListResponseSchema.parse(res.body);
      expect(list.items.map((item) => item.habitId)).toEqual([mine]);
    });
  });

  describe('DELETE /habits/:habitId/contract', () => {
    it('tears it up (204), and repeating it is a 404', async () => {
      const habitId = await newHabit(alice);
      await as(alice).put(`/habits/${habitId}/contract`).send(contract).expect(201);
      await as(alice).delete(`/habits/${habitId}/contract`).expect(204);
      await as(alice).get(`/habits/${habitId}/contract`).expect(404);
      await as(alice).delete(`/habits/${habitId}/contract`).expect(404);
    });
  });

  it('keeps contracts private to their owner (404 for anyone else)', async () => {
    const habitId = await newHabit(alice);
    await as(alice).put(`/habits/${habitId}/contract`).send(contract).expect(201);

    await expectUserIsolation(app, {
      intruder: bob,
      requests: [
        (h) => h.get(`${API}/habits/${habitId}/contract`),
        (h) =>
          h.put(`${API}/habits/${habitId}/contract`).send({ ...contract, consequence: 'Hacked' }),
        (h) => h.delete(`${API}/habits/${habitId}/contract`),
      ],
      ownerStillSees: async () => {
        const res = await as(alice).get(`/habits/${habitId}/contract`).expect(200);
        expect(res.body).toMatchObject({ ...contract, signedAt: null });
      },
    });
  });
});
