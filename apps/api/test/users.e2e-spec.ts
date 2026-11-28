import type { NestExpressApplication } from '@nestjs/platform-express';
import { getOptionsToken } from '@nestjs/throttler';
import { ApiErrorBodySchema, SettingsSchema, UserSchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { throttlerOptions } from '../src/common/rate-limit/throttler.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, loginDevice, registerUser, uniqueEmail } from './helpers/auth.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

describe('Account', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET/PATCH /me', () => {
    it('returns the signed-in user’s profile, without private fields', async () => {
      const device = await registerUser(app, { name: 'Karan' });
      const res = await http().get(`${API}/me`).set('Authorization', bearer(device)).expect(200);
      expect(UserSchema.strict().parse(res.body)).toMatchObject({
        id: device.userId,
        email: device.email,
        name: 'Karan',
      });
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers['etag']).toBeDefined();
    });

    it('answers 304 when the profile has not changed (ETag)', async () => {
      const device = await registerUser(app);
      const first = await http().get(`${API}/me`).set('Authorization', bearer(device));
      await http()
        .get(`${API}/me`)
        .set('Authorization', bearer(device))
        .set('If-None-Match', first.headers['etag'] as string)
        .expect(304);
    });

    it('changes and clears the name', async () => {
      const device = await registerUser(app);
      const renamed = await http()
        .patch(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ name: '  New Name ' })
        .expect(200);
      expect(renamed.body).toMatchObject({ name: 'New Name' });

      const cleared = await http()
        .patch(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ name: null })
        .expect(200);
      expect(cleared.body).toMatchObject({ name: null });
    });

    it('changes the email only with the right current password', async () => {
      const device = await registerUser(app);
      const email = uniqueEmail('moved');

      const missing = await http()
        .patch(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ email })
        .expect(400);
      expect(errorBody(missing).details).toEqual([
        { path: 'currentPassword', issue: 'Enter your current password to change your email' },
      ]);

      const wrong = await http()
        .patch(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ email, currentPassword: 'not my password' })
        .expect(403);
      expect(errorBody(wrong).code).toBe('INVALID_CREDENTIALS');

      await http()
        .patch(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ email, currentPassword: device.password })
        .expect(200);
      await loginDevice(app, { email, password: device.password });
    });

    it('refuses an email that another account uses', async () => {
      const alice = await registerUser(app);
      const bob = await registerUser(app);
      const res = await http()
        .patch(`${API}/me`)
        .set('Authorization', bearer(bob))
        .send({ email: alice.email, currentPassword: bob.password })
        .expect(409);
      expect(errorBody(res).code).toBe('ALREADY_EXISTS');
    });

    it('only ever acts on the caller’s own account (user isolation)', async () => {
      const alice = await registerUser(app, { name: 'Alice' });
      const bob = await registerUser(app, { name: 'Bob' });

      await http().patch(`${API}/me`).set('Authorization', bearer(bob)).send({ name: 'Mallory' });

      const res = await http().get(`${API}/me`).set('Authorization', bearer(alice)).expect(200);
      expect(res.body).toMatchObject({ id: alice.userId, name: 'Alice' });
    });
  });

  describe('GET/PATCH /me/settings', () => {
    it('starts with the defaults and the time zone from sign-up', async () => {
      const device = await registerUser(app, { timezone: 'Europe/London' });
      const res = await http()
        .get(`${API}/me/settings`)
        .set('Authorization', bearer(device))
        .expect(200);
      expect(SettingsSchema.parse(res.body)).toMatchObject({
        weekStartsOn: 1,
        reviewDay: 0,
        timezone: 'Europe/London',
        theme: 'system',
        onboardingDone: false,
      });
    });

    it('is shared by every device of the account', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);

      const patched = await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(phone))
        .send({ weekStartsOn: 0, theme: 'dark' })
        .expect(200);
      expect(patched.body).toMatchObject({ weekStartsOn: 0, theme: 'dark', reviewDay: 0 });

      const res = await http()
        .get(`${API}/me/settings`)
        .set('Authorization', bearer(laptop))
        .expect(200);
      expect(res.body).toMatchObject({ weekStartsOn: 0, theme: 'dark' });
    });

    it('updates only the fields sent, so changes from two devices both survive', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);

      await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(phone))
        .send({ theme: 'light' });
      await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(laptop))
        .send({ reviewDay: 5 });

      const res = await http().get(`${API}/me/settings`).set('Authorization', bearer(phone));
      expect(res.body).toMatchObject({ theme: 'light', reviewDay: 5 });
    });

    it('validates with the shared schema', async () => {
      const device = await registerUser(app);
      const res = await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(device))
        .send({ reviewDay: 9, timezone: 'Nowhere/Land' })
        .expect(400);
      expect(errorBody(res).details?.map((d) => d.path)).toEqual(['reviewDay', 'timezone']);

      await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(device))
        .send({})
        .expect(400);
    });

    it('keeps each user’s settings separate (user isolation)', async () => {
      const alice = await registerUser(app);
      const bob = await registerUser(app);
      await http()
        .patch(`${API}/me/settings`)
        .set('Authorization', bearer(bob))
        .send({ theme: 'dark' });

      const res = await http().get(`${API}/me/settings`).set('Authorization', bearer(alice));
      expect(res.body).toMatchObject({ theme: 'system' });
    });
  });

  describe('DELETE /me', () => {
    it('needs the password', async () => {
      const device = await registerUser(app);
      await http().delete(`${API}/me`).set('Authorization', bearer(device)).send({}).expect(400);
      const wrong = await http()
        .delete(`${API}/me`)
        .set('Authorization', bearer(device))
        .send({ password: 'not my password' })
        .expect(403);
      expect(errorBody(wrong).code).toBe('INVALID_CREDENTIALS');
      await http().get(`${API}/me`).set('Authorization', bearer(device)).expect(200);
    });

    it('deletes the account and all of its data, and signs out every device', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);
      const bystander = await registerUser(app);

      const res = await http()
        .delete(`${API}/me`)
        .set('Authorization', bearer(phone))
        .send({ password: phone.password })
        .expect(204);
      expect(res.headers['set-cookie']?.[0]).toMatch(/^refresh_token=;/);

      expect(await prisma.user.findUnique({ where: { id: phone.userId } })).toBeNull();
      expect(await prisma.session.count({ where: { userId: phone.userId } })).toBe(0);
      expect(await prisma.settings.count({ where: { userId: phone.userId } })).toBe(0);

      await http().get(`${API}/me`).set('Authorization', bearer(laptop)).expect(401);
      await http().post(`${API}/auth/refresh`).set('Cookie', laptop.refreshCookie).expect(401);
      await http()
        .post(`${API}/auth/login`)
        .send({ email: phone.email, password: phone.password })
        .expect(401);

      // Other accounts are untouched.
      await http().get(`${API}/me`).set('Authorization', bearer(bystander)).expect(200);
    });
  });

  describe('API docs', () => {
    it('documents the account and auth endpoints', async () => {
      const res = await http().get('/api/docs-json').expect(200);
      expect(Object.keys((res.body as { paths: object }).paths)).toEqual(
        expect.arrayContaining([
          '/api/v1/auth/register',
          '/api/v1/auth/login',
          '/api/v1/auth/refresh',
          '/api/v1/auth/logout',
          '/api/v1/auth/sessions',
          '/api/v1/auth/sessions/{id}',
          '/api/v1/auth/password/change',
          '/api/v1/me',
          '/api/v1/me/settings',
        ]),
      );
    });
  });
});

describe('Rate limiting', () => {
  const AUTH_LIMIT = 3;
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder
        .overrideProvider(getOptionsToken())
        .useValue(throttlerOptions({ perMinute: 1000, authPerMinute: AUTH_LIMIT })),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('limits login attempts per IP, answering 429 RATE_LIMITED with Retry-After', async () => {
    const attempt = () =>
      http()
        .post(`${API}/auth/login`)
        .send({ email: uniqueEmail('brute'), password: 'guess guess' });

    for (let i = 0; i < AUTH_LIMIT; i++) await attempt().expect(401);

    const limited = await attempt().expect(429);
    expect(errorBody(limited).code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not apply the strict limit to ordinary endpoints or health checks', async () => {
    for (let i = 0; i < AUTH_LIMIT + 2; i++) {
      await http().get(`${API}/health`).expect(200);
      await http().get(`${API}/me`).expect(401); // not 429
    }
  });
});
