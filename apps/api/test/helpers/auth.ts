import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AuthResponseSchema, type RegisterRequest } from '@habit/shared';
import request, { type Response } from 'supertest';
import { expect } from 'vitest';

export const API = '/api/v1';
export const DEFAULT_PASSWORD = 'correct horse battery staple';

/** A logged-in device of a test user: what a browser would hold after register or login. */
export interface TestDevice {
  userId: string;
  email: string;
  password: string;
  accessToken: string;
  /** `refresh_token=…`, ready to send as a Cookie header. */
  refreshCookie: string;
  sessionId: string;
}

/** Unique per call, so test files never collide in the shared test database. */
export const uniqueEmail = (label = 'user') => `${label}-${randomUUID()}@example.test`;

/** The `refresh_token=…` pair from a response's Set-Cookie header, if it set one. */
export function refreshCookieFrom(res: Response): string | undefined {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const cookie = cookies.find(
    (c) => c.startsWith('refresh_token=') && !c.startsWith('refresh_token=;'),
  );
  return cookie?.split(';')[0];
}

/** The session id (`sid` claim) inside an access token. */
export function sessionIdOf(accessToken: string): string {
  const payload = JSON.parse(Buffer.from(accessToken.split('.')[1]!, 'base64url').toString()) as {
    sid: string;
  };
  return payload.sid;
}

function toDevice(res: Response, password: string): TestDevice {
  const body = AuthResponseSchema.parse(res.body);
  const refreshCookie = refreshCookieFrom(res);
  expect(refreshCookie, 'the response should set the refresh cookie').toBeDefined();
  return {
    userId: body.user.id,
    email: body.user.email,
    password,
    accessToken: body.accessToken,
    refreshCookie: refreshCookie!,
    sessionId: sessionIdOf(body.accessToken),
  };
}

/** Registers a new user through the API. Returns the signing-up device. */
export async function registerUser(
  app: NestExpressApplication,
  overrides: Partial<RegisterRequest> = {},
  userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131.0 Mobile Safari/537.36',
): Promise<TestDevice> {
  const body = { email: uniqueEmail(), password: DEFAULT_PASSWORD, ...overrides };
  const res = await request(app.getHttpServer())
    .post(`${API}/auth/register`)
    .set('User-Agent', userAgent)
    .send(body)
    .expect(201);
  return toDevice(res, body.password);
}

/** Logs an existing user in on another "device" (a new session). */
export async function loginDevice(
  app: NestExpressApplication,
  { email, password }: { email: string; password: string },
  userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36',
): Promise<TestDevice> {
  const res = await request(app.getHttpServer())
    .post(`${API}/auth/login`)
    .set('User-Agent', userAgent)
    .send({ email, password })
    .expect(200);
  return toDevice(res, password);
}

/** `Authorization` header value for a device. */
export const bearer = (device: Pick<TestDevice, 'accessToken'>) => `Bearer ${device.accessToken}`;
