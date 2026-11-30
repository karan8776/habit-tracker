import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { validateEnv } from './config/env.js';
import { RemindersModule } from './modules/reminders/reminders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

/** What the worker process loads: configuration, logging, the database and the reminders. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    LoggerModule.forRoot({ pinoHttp: { level: process.env['LOG_LEVEL'] ?? 'info' } }),
    PrismaModule,
    RemindersModule,
  ],
})
export class WorkerModule {}
