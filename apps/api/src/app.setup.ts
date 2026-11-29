import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, ErrorCode, REQUEST_ID_HEADER } from '@habit/shared';
import cookieParser from 'cookie-parser';
import { json, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { REFRESH_COOKIE_NAME } from './common/auth/refresh-cookie.js';
import type { Env } from './config/env.js';

export const SWAGGER_PATH = 'api/docs';

/**
 * `POST /import` takes a whole export file (about 0.5 MB per year of daily check-ins). Every other
 * route keeps Express's 100 kB default.
 */
export const IMPORT_BODY_LIMIT = '10mb';

/**
 * HTTP-level setup shared by `main.ts` and the integration tests, so tests exercise
 * exactly the same middleware, prefix and CORS rules as production.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX.replace(/^\//, ''));
  // Behind the host's proxies, so req.ip is the client's address (rate limits are per IP).
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));
  app.use(helmet());
  app.use(cookieParser());
  app.use(cacheControl);
  // Registered before Nest's own JSON parser, which then skips the already-parsed body.
  app.use(`${API_PREFIX}/import`, importBodyParser);
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true, // needed for the refresh-token cookie (Phase 1)
    exposedHeaders: [REQUEST_ID_HEADER, 'ETag'],
  });
  app.enableShutdownHooks();

  if (config.get('ENABLE_SWAGGER', { infer: true })) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Habit Tracker API')
        .setDescription('REST API for the Atomic Habits tracker. See docs/06-api-and-sync.md.')
        .setVersion(config.get('APP_VERSION', { infer: true }))
        .addBearerAuth()
        .addCookieAuth(REFRESH_COOKIE_NAME)
        .build(),
    );
    SwaggerModule.setup(SWAGGER_PATH, app, document, { jsonDocumentUrl: `${SWAGGER_PATH}-json` });
  }
}

const AUTH_PATH_PREFIX = `${API_PREFIX}/auth/`;

/**
 * API data is private to one user: browsers may keep it but must revalidate (ETag → 304), and
 * shared caches must not store it. Auth responses carry tokens, so they are never stored at all.
 */
function cacheControl(req: Request, res: Response, next: NextFunction): void {
  res.setHeader(
    'Cache-Control',
    req.path.startsWith(AUTH_PATH_PREFIX) ? 'no-store' : 'private, no-cache',
  );
  next();
}

const parseImportJson = json({ limit: IMPORT_BODY_LIMIT });

/**
 * The import route's JSON parser. A named wrapper on purpose: Nest skips registering its global
 * parser if it finds a middleware named `jsonParser`, which would leave every other route
 * without one. An oversized file gets the standard error body.
 */
function importBodyParser(req: Request, res: Response, next: NextFunction): void {
  parseImportJson(req, res, (error?: unknown) => {
    if ((error as { type?: string } | undefined)?.type === 'entity.too.large') {
      res.status(413).json({
        error: {
          code: ErrorCode.PayloadTooLarge,
          message: `The file is too large to import (${IMPORT_BODY_LIMIT} at most).`,
        },
      });
      return;
    }
    next(error);
  });
}
