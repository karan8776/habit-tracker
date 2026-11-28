import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { ApiErrorBodySchema, AuthResponseSchema, SessionListResponseSchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import {
  API,
  bearer,
  DEFAULT_PASSWORD,
  loginDevice,
  refreshCookieFrom,
  registerUser,
  sessionIdOf,
  uniqueEmail,
} from './helpers/auth.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorCode = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error.code;

describe('Auth', () => {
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

  describe('POST /auth/register', () => {
    it('creates the account, its settings and this device’s session', async () => {
      const email = uniqueEmail('new');
      const res = await http()
        .post(`${API}/auth/register`)
        .set(
          'User-Agent',
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1',
        )
        .send({ email, password: DEFAULT_PASSWORD, name: 'Karan', timezone: 'Asia/Kolkata' })
        .expect(201);

      const body = AuthResponseSchema.parse(res.body);
      expect(body.user).toMatchObject({ email, name: 'Karan' });
      expect(body.expiresIn).toBe(900);
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);

      const settings = await prisma.settings.findUnique({ where: { userId: body.user.id } });
      expect(settings).toMatchObject({ timezone: 'Asia/Kolkata', weekStartsOn: 1, reviewDay: 0 });

      const session = await prisma.session.findUnique({
        where: { id: sessionIdOf(body.accessToken) },
      });
      expect(session).toMatchObject({ userId: body.user.id, deviceName: 'Safari on iPhone' });
    });

    it('sets the refresh token as an httpOnly cookie scoped to /api/v1/auth, never in the body', async () => {
      const res = await http()
        .post(`${API}/auth/register`)
        .send({ email: uniqueEmail(), password: DEFAULT_PASSWORD })
        .expect(201);

      const setCookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
      expect(setCookie).toMatch(/^refresh_token=[0-9a-f-]{36}\.[\w-]{43};/);
      expect(setCookie).toContain('Path=/api/v1/auth');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).toMatch(/Expires=/);
      expect(res.body).not.toHaveProperty('refreshToken');
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('stores a password hash, not the password', async () => {
      const device = await registerUser(app);
      const user = await prisma.user.findUniqueOrThrow({ where: { id: device.userId } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(DEFAULT_PASSWORD);
    });

    it('refuses an email that is already registered, ignoring case', async () => {
      const email = uniqueEmail('taken');
      await registerUser(app, { email });
      const res = await http()
        .post(`${API}/auth/register`)
        .send({ email: email.toUpperCase(), password: DEFAULT_PASSWORD })
        .expect(409);
      expect(errorCode(res)).toBe('ALREADY_EXISTS');
    });

    it('validates the body with the shared schema', async () => {
      const res = await http()
        .post(`${API}/auth/register`)
        .send({ email: 'not-an-email', password: 'short' })
        .expect(400);
      expect(ApiErrorBodySchema.parse(res.body).error).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: [
          { path: 'email', issue: 'Enter a valid email address' },
          { path: 'password', issue: 'Use at least 10 characters' },
        ],
      });
    });

    it('falls back to UTC for a time zone the server does not know', async () => {
      const device = await registerUser(app, { timezone: 'Mars/Olympus_Mons' });
      const settings = await prisma.settings.findUniqueOrThrow({
        where: { userId: device.userId },
      });
      expect(settings.timezone).toBe('UTC');
    });
  });

  describe('POST /auth/login', () => {
    it('logs a second device in with its own session', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);
      expect(laptop.userId).toBe(phone.userId);
      expect(laptop.sessionId).not.toBe(phone.sessionId);

      const session = await prisma.session.findUniqueOrThrow({ where: { id: laptop.sessionId } });
      expect(session.deviceName).toBe('Chrome on Windows');
    });

    it('accepts any letter case in the email and keeps a device name sent by the app', async () => {
      const phone = await registerUser(app);
      const res = await http()
        .post(`${API}/auth/login`)
        .send({
          email: phone.email.toUpperCase(),
          password: phone.password,
          deviceName: 'Work laptop',
        })
        .expect(200);
      const session = await prisma.session.findUniqueOrThrow({
        where: { id: sessionIdOf(AuthResponseSchema.parse(res.body).accessToken) },
      });
      expect(session.deviceName).toBe('Work laptop');
    });

    it('gives the same generic error for a wrong password and an unknown email', async () => {
      const phone = await registerUser(app);
      const wrongPassword = await http()
        .post(`${API}/auth/login`)
        .send({ email: phone.email, password: 'wrong password!' })
        .expect(401);
      const unknownEmail = await http()
        .post(`${API}/auth/login`)
        .send({ email: uniqueEmail('ghost'), password: 'wrong password!' })
        .expect(401);

      for (const res of [wrongPassword, unknownEmail]) {
        expect(ApiErrorBodySchema.parse(res.body).error).toMatchObject({
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.',
        });
        expect(refreshCookieFrom(res)).toBeUndefined();
      }
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the refresh cookie and returns a working access token', async () => {
      const device = await registerUser(app);
      const res = await http()
        .post(`${API}/auth/refresh`)
        .set('Cookie', device.refreshCookie)
        .expect(200);

      const body = AuthResponseSchema.parse(res.body);
      const rotated = refreshCookieFrom(res);
      expect(rotated).toBeDefined();
      expect(rotated).not.toBe(device.refreshCookie);
      expect(sessionIdOf(body.accessToken)).toBe(device.sessionId);

      await http().get(`${API}/me`).set('Authorization', bearer(body)).expect(200);
      // The rotated cookie works for the next refresh.
      await http().post(`${API}/auth/refresh`).set('Cookie', rotated!).expect(200);
    });

    it('lets two tabs refresh with the same cookie at the same moment', async () => {
      const device = await registerUser(app);
      const [first, second] = await Promise.all([
        http().post(`${API}/auth/refresh`).set('Cookie', device.refreshCookie),
        http().post(`${API}/auth/refresh`).set('Cookie', device.refreshCookie),
      ]);
      expect([first.status, second.status]).toEqual([200, 200]);
      // Exactly one of them rotated the cookie; the other only got an access token.
      expect([refreshCookieFrom(first), refreshCookieFrom(second)].filter(Boolean)).toHaveLength(1);
    });

    it('detects reuse of an old refresh token and revokes the whole session', async () => {
      const device = await registerUser(app);
      const res = await http().post(`${API}/auth/refresh`).set('Cookie', device.refreshCookie);
      const rotated = refreshCookieFrom(res)!;

      // Let the short grace window for concurrent tabs pass.
      await prisma.session.update({
        where: { id: device.sessionId },
        data: { rotatedAt: new Date(Date.now() - 60_000) },
      });

      const reuse = await http()
        .post(`${API}/auth/refresh`)
        .set('Cookie', device.refreshCookie)
        .expect(401);
      expect(errorCode(reuse)).toBe('UNAUTHENTICATED');
      expect(reuse.headers['set-cookie']?.[0]).toMatch(/^refresh_token=;/); // cleared

      // Whoever holds the latest token is signed out too: we can't tell thief from owner.
      await http().post(`${API}/auth/refresh`).set('Cookie', rotated).expect(401);
      await http().get(`${API}/me`).set('Authorization', bearer(device)).expect(401);
      const session = await prisma.session.findUniqueOrThrow({ where: { id: device.sessionId } });
      expect(session.revokedAt).not.toBeNull();
    });

    it('refuses a missing, malformed, forged or expired cookie', async () => {
      const device = await registerUser(app);
      const forged = `refresh_token=${device.sessionId}.${'A'.repeat(43)}`;

      await http().post(`${API}/auth/refresh`).expect(401);
      await http().post(`${API}/auth/refresh`).set('Cookie', 'refresh_token=garbage').expect(401);

      const other = await registerUser(app);
      await prisma.session.update({
        where: { id: other.sessionId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await http().post(`${API}/auth/refresh`).set('Cookie', other.refreshCookie).expect(401);

      // A forged secret for a real session id counts as reuse: that session is revoked.
      await http().post(`${API}/auth/refresh`).set('Cookie', forged).expect(401);
      await http().post(`${API}/auth/refresh`).set('Cookie', device.refreshCookie).expect(401);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes this device’s session and clears the cookie', async () => {
      const device = await registerUser(app);
      const res = await http()
        .post(`${API}/auth/logout`)
        .set('Cookie', device.refreshCookie)
        .expect(204);
      expect(res.headers['set-cookie']?.[0]).toMatch(
        /^refresh_token=; Path=\/api\/v1\/auth;.*Expires=Thu, 01 Jan 1970/,
      );

      await http().post(`${API}/auth/refresh`).set('Cookie', device.refreshCookie).expect(401);
      await http().get(`${API}/me`).set('Authorization', bearer(device)).expect(401);
    });

    it('succeeds without a cookie, so the app can always log out', async () => {
      await http().post(`${API}/auth/logout`).expect(204);
    });
  });

  describe('access tokens', () => {
    it('protects every non-public route', async () => {
      const res = await http().get(`${API}/me`).expect(401);
      expect(errorCode(res)).toBe('UNAUTHENTICATED');
      await http().get(`${API}/me`).set('Authorization', 'Bearer not.a.jwt').expect(401);
      await http().get(`${API}/auth/sessions`).expect(401);
    });

    it('answers TOKEN_EXPIRED for an expired token, so the client refreshes and retries', async () => {
      const device = await registerUser(app);
      const expired = await app
        .get(JwtService)
        .signAsync(
          { sid: device.sessionId, exp: Math.floor(Date.now() / 1000) - 60 },
          { subject: device.userId },
        );
      const res = await http()
        .get(`${API}/me`)
        .set('Authorization', `Bearer ${expired}`)
        .expect(401);
      expect(errorCode(res)).toBe('TOKEN_EXPIRED');
    });

    it('refuses a token signed with another secret', async () => {
      const device = await registerUser(app);
      const forged = await new JwtService({ secret: 'x'.repeat(40) }).signAsync(
        { sid: device.sessionId },
        { subject: device.userId, issuer: 'habit-tracker-api', audience: 'habit-tracker' },
      );
      const res = await http()
        .get(`${API}/me`)
        .set('Authorization', `Bearer ${forged}`)
        .expect(401);
      expect(errorCode(res)).toBe('UNAUTHENTICATED');
    });
  });

  describe('devices: /auth/sessions', () => {
    it('lists the user’s devices, marking this one', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);

      const res = await http()
        .get(`${API}/auth/sessions`)
        .set('Authorization', bearer(laptop))
        .expect(200);
      const { items } = SessionListResponseSchema.parse(res.body);
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({
        id: laptop.sessionId,
        current: true,
        deviceName: 'Chrome on Windows',
      });
      expect(items[1]).toMatchObject({
        id: phone.sessionId,
        current: false,
        deviceName: 'Chrome on Android',
      });
      expect(JSON.stringify(items)).not.toMatch(/hash|userAgent/i);
    });

    it('signs out another device immediately: its access token and refresh cookie stop working', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);

      await http()
        .delete(`${API}/auth/sessions/${phone.sessionId}`)
        .set('Authorization', bearer(laptop))
        .expect(204);

      const revoked = await http().get(`${API}/me`).set('Authorization', bearer(phone)).expect(401);
      expect(errorCode(revoked)).toBe('UNAUTHENTICATED');
      await http().post(`${API}/auth/refresh`).set('Cookie', phone.refreshCookie).expect(401);

      // The laptop is unaffected, and the phone no longer appears.
      const res = await http()
        .get(`${API}/auth/sessions`)
        .set('Authorization', bearer(laptop))
        .expect(200);
      expect(SessionListResponseSchema.parse(res.body).items.map((s) => s.id)).toEqual([
        laptop.sessionId,
      ]);
    });

    it('signs out all other devices, keeping this one', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);
      const tablet = await loginDevice(app, phone);

      await http().delete(`${API}/auth/sessions`).set('Authorization', bearer(laptop)).expect(204);

      await http().get(`${API}/me`).set('Authorization', bearer(phone)).expect(401);
      await http().get(`${API}/me`).set('Authorization', bearer(tablet)).expect(401);
      await http().get(`${API}/me`).set('Authorization', bearer(laptop)).expect(200);
    });

    it('answers 404 for an unknown device and 400 for a malformed id', async () => {
      const device = await registerUser(app);
      await http()
        .delete(`${API}/auth/sessions/0b9c8f4e-6a0d-4b5e-9a37-2f1c5d7e8a90`)
        .set('Authorization', bearer(device))
        .expect(404);
      await http()
        .delete(`${API}/auth/sessions/nope`)
        .set('Authorization', bearer(device))
        .expect(400);
    });

    it('never lets one user sign out another user’s device (user isolation)', async () => {
      const alice = await registerUser(app);
      const bob = await registerUser(app);

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [(h) => h.delete(`${API}/auth/sessions/${alice.sessionId}`)],
        ownerStillSees: async () => {
          await http().get(`${API}/me`).set('Authorization', bearer(alice)).expect(200);
          const res = await http().get(`${API}/auth/sessions`).set('Authorization', bearer(alice));
          expect(SessionListResponseSchema.parse(res.body).items.map((s) => s.id)).toEqual([
            alice.sessionId,
          ]);
        },
      });

      // Bob's own list never shows Alice's device, and "sign out others" doesn't reach her.
      await http().delete(`${API}/auth/sessions`).set('Authorization', bearer(bob)).expect(204);
      await http().get(`${API}/me`).set('Authorization', bearer(alice)).expect(200);
    });
  });

  describe('POST /auth/password/change', () => {
    it('changes the password and signs out every other device', async () => {
      const phone = await registerUser(app);
      const laptop = await loginDevice(app, phone);
      const newPassword = 'a brand new password';

      await http()
        .post(`${API}/auth/password/change`)
        .set('Authorization', bearer(laptop))
        .send({ currentPassword: phone.password, newPassword })
        .expect(204);

      await http().get(`${API}/me`).set('Authorization', bearer(phone)).expect(401);
      await http().get(`${API}/me`).set('Authorization', bearer(laptop)).expect(200);
      await http()
        .post(`${API}/auth/login`)
        .send({ email: phone.email, password: phone.password })
        .expect(401);
      await http()
        .post(`${API}/auth/login`)
        .send({ email: phone.email, password: newPassword })
        .expect(200);
    });

    it('refuses a wrong current password with 403 (not 401, which would make clients refresh)', async () => {
      const device = await registerUser(app);
      const res = await http()
        .post(`${API}/auth/password/change`)
        .set('Authorization', bearer(device))
        .send({ currentPassword: 'not my password', newPassword: 'a brand new password' })
        .expect(403);
      expect(ApiErrorBodySchema.parse(res.body).error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        details: [{ path: 'currentPassword' }],
      });
    });
  });
});
