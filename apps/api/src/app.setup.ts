import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, REQUEST_ID_HEADER } from '@habit/shared';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { Env } from './config/env.js';

export const SWAGGER_PATH = 'api/docs';

/**
 * HTTP-level setup shared by `main.ts` and the integration tests, so tests exercise
 * exactly the same middleware, prefix and CORS rules as production.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX.replace(/^\//, ''));
  app.use(helmet());
  app.use(cookieParser());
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
        .build(),
    );
    SwaggerModule.setup(SWAGGER_PATH, app, document, { jsonDocumentUrl: `${SWAGGER_PATH}-json` });
  }
}
