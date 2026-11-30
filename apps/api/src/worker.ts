import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module.js';
import { ReminderWorker } from './modules/reminders/reminder-worker.js';

/**
 * The background worker: a Nest application context with no HTTP server. It sends push reminders
 * (docs/02-architecture.md §7). Run it as its own process (`pnpm --filter @habit/api start:worker`),
 * or set RUN_WORKER=true to run it inside the API when the host has no place for a second process.
 */
const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
app.useLogger(app.get(Logger));
app.enableShutdownHooks();
await app.get(ReminderWorker).start();
