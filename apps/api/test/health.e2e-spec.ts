import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema, HealthResponseSchema, ReadinessResponseSchema } from '@habit/shared';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';

describe('System endpoints', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/v1/health', () => {
    it('reports the API is alive, in the shared response shape', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
      expect(HealthResponseSchema.parse(res.body)).toMatchObject({
        status: 'ok',
        service: 'habit-tracker-api',
      });
    });

    it('gives every response a request ID, and reuses a valid incoming one', async () => {
      const generated = await request(app.getHttpServer()).get('/api/v1/health');
      expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

      const reused = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('x-request-id', 'lb-trace-123');
      expect(reused.headers['x-request-id']).toBe('lb-trace-123');

      const unsafe = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('x-request-id', 'bad id <script>');
      expect(unsafe.headers['x-request-id']).not.toBe('bad id <script>');
    });

    it('sends security headers', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('GET /api/v1/ready', () => {
    it('is ready when the database is reachable', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/ready').expect(200);
      expect(ReadinessResponseSchema.parse(res.body)).toMatchObject({
        status: 'ok',
        details: { database: { status: 'up' } },
      });
    });
  });

  describe('errors', () => {
    it('returns unknown routes in the standard error format', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);
      const body = ApiErrorBodySchema.parse(res.body);
      expect(body.error.code).toBe('NOT_FOUND');
      expect(body.error.requestId).toBe(res.headers['x-request-id']);
    });
  });

  describe('CORS', () => {
    it('allows the configured web app origin, with credentials', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/health')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('does not allow other origins', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/health')
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('API docs', () => {
    it('publishes an OpenAPI document generated from the shared schemas', async () => {
      const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
      const doc = res.body as { paths: Record<string, unknown> };
      expect(Object.keys(doc.paths)).toEqual(
        expect.arrayContaining([
          '/api/v1/health',
          '/api/v1/ready',
          '/api/v1/identities/{id}',
          '/api/v1/habits/{id}',
          '/api/v1/habits/{id}/{action}',
          '/api/v1/habits/order',
        ]),
      );
    });
  });
});

describe('GET /api/v1/ready when the database is down', () => {
  let app: NestExpressApplication;
  let unreachable: PrismaClient;

  beforeAll(async () => {
    // Port 1 is never a Postgres server, so every query fails fast.
    unreachable = new PrismaClient({
      adapter: new PrismaPg({ connectionString: 'postgresql://nobody:x@127.0.0.1:1/none' }),
    });
    app = await createTestApp((builder) =>
      builder.overrideProvider(PrismaService).useValue(unreachable),
    );
  });

  afterAll(async () => {
    await app.close();
    await unreachable.$disconnect();
  });

  it('answers 503 and names the failing dependency', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/ready').expect(503);
    expect(ReadinessResponseSchema.parse(res.body)).toMatchObject({
      status: 'error',
      details: { database: { status: 'down' } },
    });
  });

  it('still reports liveness, so the platform does not restart a healthy process', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
  });
});
