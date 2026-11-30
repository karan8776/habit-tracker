import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Mailer } from '../src/common/mail/mailer.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, loginDevice, registerUser, uniqueEmail } from './helpers/auth.js';
import { RecordingMailer } from './helpers/mail.js';

const errorCode = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error.code;
const NEW_PASSWORD = 'a brand new passphrase 42';

describe('Password reset', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const mailer = new RecordingMailer();
  const http = () => request(app.getHttpServer());
  const forgot = (email: string) => http().post(`${API}/auth/password/forgot`).send({ email });
  const reset = (token: string, newPassword = NEW_PASSWORD) =>
    http().post(`${API}/auth/password/reset`).send({ token, newPassword });
  /** Lets the test ask again right away, bypassing the one-link-per-minute limit. */
  const forgetLastRequest = (userId: string) =>
    prisma.passwordResetToken.updateMany({
      where: { userId },
      data: { createdAt: new Date(Date.now() - 5 * 60_000) },
    });

  beforeAll(async () => {
    app = await createTestApp((builder) => builder.overrideProvider(Mailer).useValue(mailer));
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('emails a link, and the new password works after using it', async () => {
    const device = await registerUser(app);
    expect((await forgot(device.email)).status).toBe(204);

    const [message] = mailer.to(device.email);
    expect(message?.subject).toMatch(/reset/i);
    expect(message?.text).toContain('/reset-password?token=');
    expect(message?.html).toContain('Choose a new password');

    expect((await reset(mailer.lastResetToken(device.email))).status).toBe(204);

    const oldLogin = await http()
      .post(`${API}/auth/login`)
      .send({ email: device.email, password: device.password });
    expect(oldLogin.status).toBe(401);
    const newLogin = await http()
      .post(`${API}/auth/login`)
      .send({ email: device.email, password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);
  });

  it('answers 204 for an address with no account, and sends nothing', async () => {
    const email = uniqueEmail('nobody');
    expect((await forgot(email)).status).toBe(204);
    expect(mailer.to(email)).toHaveLength(0);
  });

  it('is case-insensitive about the email', async () => {
    const device = await registerUser(app);
    await forgot(device.email.toUpperCase());
    expect(mailer.to(device.email)).toHaveLength(1);
  });

  it('refuses a malformed email with the standard validation error', async () => {
    const res = await forgot('not-an-email');
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });

  it('sends one link per account per minute', async () => {
    const device = await registerUser(app);
    await forgot(device.email);
    await forgot(device.email);
    expect(mailer.to(device.email)).toHaveLength(1);
  });

  it('only the newest link works', async () => {
    const device = await registerUser(app);
    await forgot(device.email);
    const first = mailer.lastResetToken(device.email);
    await forgetLastRequest(device.userId);
    await forgot(device.email);
    const second = mailer.lastResetToken(device.email);
    expect(second).not.toBe(first);

    const stale = await reset(first);
    expect(stale.status).toBe(400);
    expect(errorCode(stale)).toBe('INVALID_RESET_TOKEN');
    expect((await reset(second)).status).toBe(204);
  });

  it('a link works once', async () => {
    const device = await registerUser(app);
    await forgot(device.email);
    const token = mailer.lastResetToken(device.email);
    expect((await reset(token)).status).toBe(204);
    const again = await reset(token, 'yet another passphrase 77');
    expect(again.status).toBe(400);
    expect(errorCode(again)).toBe('INVALID_RESET_TOKEN');
    // The password from the first use is still the one that works.
    const login = await http()
      .post(`${API}/auth/login`)
      .send({ email: device.email, password: NEW_PASSWORD });
    expect(login.status).toBe(200);
  });

  it('refuses an expired link', async () => {
    const device = await registerUser(app);
    await forgot(device.email);
    const token = mailer.lastResetToken(device.email);
    await prisma.passwordResetToken.updateMany({
      where: { userId: device.userId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await reset(token);
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('INVALID_RESET_TOKEN');
  });

  it('refuses a made-up token and a weak new password', async () => {
    const unknown = await reset('x'.repeat(43));
    expect(unknown.status).toBe(400);
    expect(errorCode(unknown)).toBe('INVALID_RESET_TOKEN');

    const device = await registerUser(app);
    await forgot(device.email);
    const weak = await reset(mailer.lastResetToken(device.email), 'short');
    expect(weak.status).toBe(400);
    expect(errorCode(weak)).toBe('VALIDATION_FAILED');
    // A rejected password doesn't spend the link.
    expect((await reset(mailer.lastResetToken(device.email))).status).toBe(204);
  });

  it('signs out every device, including ones with a valid access token', async () => {
    const phone = await registerUser(app);
    const laptop = await loginDevice(app, phone);
    expect((await http().get(`${API}/me`).set('Authorization', bearer(laptop))).status).toBe(200);

    await forgot(phone.email);
    await reset(mailer.lastResetToken(phone.email));

    expect((await http().get(`${API}/me`).set('Authorization', bearer(phone))).status).toBe(401);
    expect((await http().get(`${API}/me`).set('Authorization', bearer(laptop))).status).toBe(401);
    const refresh = await http().post(`${API}/auth/refresh`).set('Cookie', laptop.refreshCookie);
    expect(refresh.status).toBe(401);
  });

  it('keeps only a hash of the token in the database', async () => {
    const device = await registerUser(app);
    await forgot(device.email);
    const token = mailer.lastResetToken(device.email);
    const rows = await prisma.passwordResetToken.findMany({ where: { userId: device.userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).not.toBe(token);
    expect(rows[0]?.tokenHash).not.toContain(token);
  });

  it('does not fail the request when the email provider is down', async () => {
    const device = await registerUser(app);
    mailer.failNext = true;
    expect((await forgot(device.email)).status).toBe(204);
  });

  it('is removed with the account', async () => {
    const device = await registerUser(app);
    await forgot(device.email);
    const res = await http()
      .delete(`${API}/me`)
      .set('Authorization', bearer(device))
      .send({ password: device.password });
    expect(res.status).toBe(204);
    expect(await prisma.passwordResetToken.count({ where: { userId: device.userId } })).toBe(0);
  });
});
