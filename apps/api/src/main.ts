import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { ReminderWorker } from './modules/reminders/reminder-worker.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
configureApp(app);

const config = app.get<ConfigService<Env, true>>(ConfigService);
await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');

// For hosts with no room for a second process: send reminders from this one.
if (config.get('RUN_WORKER', { infer: true })) {
  app.enableShutdownHooks();
  await app.get(ReminderWorker).start();
}
