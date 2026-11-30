import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiErrorBodySchema,
  PushConfigResponseSchema,
  PushSubscriptionResponseSchema,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PushSender } from '../src/modules/push/push-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, loginDevice, registerUser } from './helpers/auth.js';
import { RecordingPushSender, subscriptionBody } from './helpers/push.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorCode = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error.code;

describe('Push subscriptions', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const sender = new RecordingPushSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp((builder) => builder.overrideProvider(PushSender).useValue(sender));
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /push/config', () => {
    it('gives the VAPID public key', async () => {
      const device = await registerUser(app);
      const res = await http().get(`${API}/push/config`).set('Authorization', bearer(device));
      expect(res.status).toBe(200);
      expect(PushConfigResponseSchema.parse(res.body)).toEqual({
        enabled: true,
        publicKey: 'test-vapid-public-key',
      });
    });

    it('needs a login', async () => {
      expect((await http().get(`${API}/push/config`)).status).toBe(401);
    });
  });

  describe('POST /push/subscriptions', () => {
    it('stores the subscription for this device’s session: 201, then 200 for the same browser', async () => {
      const device = await registerUser(app);
      const body = subscriptionBody();
      const first = await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(device))
        .send(body);
      expect(first.status).toBe(201);
      const { id } = PushSubscriptionResponseSchema.parse(first.body);

      const row = await prisma.pushSubscription.findUnique({ where: { id } });
      expect(row).toMatchObject({
        userId: device.userId,
        sessionId: device.sessionId,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
      });

      const again = await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(device))
        .send({ ...body, keys: { p256dh: 'NewKey', auth: 'NewAuth' } });
      expect(again.status).toBe(200);
      expect(PushSubscriptionResponseSchema.parse(again.body).id).toBe(id);
      expect(await prisma.pushSubscription.count({ where: { userId: device.userId } })).toBe(1);
      expect((await prisma.pushSubscription.findUnique({ where: { id } }))?.p256dh).toBe('NewKey');
    });

    it('moves a browser’s subscription to the account that registers it now', async () => {
      const alice = await registerUser(app);
      const bob = await registerUser(app);
      const body = subscriptionBody();
      await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(alice))
        .send(body)
        .expect(201);
      await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(bob))
        .send(body)
        .expect(200);
      const rows = await prisma.pushSubscription.findMany({ where: { endpoint: body.endpoint } });
      expect(rows.map((row) => row.userId)).toEqual([bob.userId]);
    });

    it.each([
      ['an endpoint that is not HTTPS', { endpoint: 'http://push.example.test/x' }],
      ['an endpoint that is not a URL', { endpoint: 'nope' }],
      ['missing keys', { keys: undefined }],
      ['an empty auth secret', { keys: { p256dh: 'abc', auth: '' } }],
    ])('refuses %s', async (_label, override) => {
      const device = await registerUser(app);
      const res = await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(device))
        .send({ ...subscriptionBody(), ...override });
      expect(res.status).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_FAILED');
    });

    it('needs a login', async () => {
      const res = await http().post(`${API}/push/subscriptions`).send(subscriptionBody());
      expect(res.status).toBe(401);
    });

    it('answers 503 when the server has no VAPID keys', async () => {
      const device = await registerUser(app);
      sender.enabled = false;
      try {
        const res = await http()
          .post(`${API}/push/subscriptions`)
          .set('Authorization', bearer(device))
          .send(subscriptionBody());
        expect(res.status).toBe(503);
        expect(errorCode(res)).toBe('SERVICE_UNAVAILABLE');
      } finally {
        sender.enabled = true;
      }
    });
  });

  describe('DELETE /push/subscriptions/:id', () => {
    const register = async (device: Awaited<ReturnType<typeof registerUser>>) => {
      const res = await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(device))
        .send(subscriptionBody())
        .expect(201);
      return PushSubscriptionResponseSchema.parse(res.body).id;
    };

    it('removes the subscription (204), and 404 the second time', async () => {
      const device = await registerUser(app);
      const id = await register(device);
      const url = `${API}/push/subscriptions/${id}`;
      expect((await http().delete(url).set('Authorization', bearer(device))).status).toBe(204);
      expect(await prisma.pushSubscription.count({ where: { id } })).toBe(0);
      expect((await http().delete(url).set('Authorization', bearer(device))).status).toBe(404);
    });

    it('is invisible to other users', async () => {
      const owner = await registerUser(app);
      const intruder = await registerUser(app);
      const id = await register(owner);
      await expectUserIsolation(app, {
        intruder,
        requests: [(h) => h.delete(`${API}/push/subscriptions/${id}`)],
        ownerStillSees: async () => {
          expect(await prisma.pushSubscription.count({ where: { id } })).toBe(1);
        },
      });
    });

    it('refuses an id that is not a UUID', async () => {
      const device = await registerUser(app);
      const res = await http()
        .delete(`${API}/push/subscriptions/not-a-uuid`)
        .set('Authorization', bearer(device));
      expect(res.status).toBe(400);
    });
  });

  it('is removed with the device’s session and with the account', async () => {
    const phone = await registerUser(app);
    const laptop = await loginDevice(app, phone);
    for (const device of [phone, laptop]) {
      await http()
        .post(`${API}/push/subscriptions`)
        .set('Authorization', bearer(device))
        .send(subscriptionBody())
        .expect(201);
    }
    expect(await prisma.pushSubscription.count({ where: { userId: phone.userId } })).toBe(2);

    await http()
      .delete(`${API}/me`)
      .set('Authorization', bearer(phone))
      .send({ password: phone.password })
      .expect(204);
    expect(await prisma.pushSubscription.count({ where: { userId: phone.userId } })).toBe(0);
  });
});
