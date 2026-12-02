import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { MailModule } from './common/mail/mail.module.js';
import { genRequestId } from './common/http/request-id.js';
import { throttlerOptions } from './common/rate-limit/throttler.config.js';
import { type Env, validateEnv } from './config/env.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ContractsModule } from './modules/contracts/contracts.module.js';
import { PeriodicReviewsModule } from './modules/periodic-reviews/periodic-reviews.module.js';
import { InsightsModule } from './modules/insights/insights.module.js';
import { EntriesModule } from './modules/entries/entries.module.js';
import { ExportModule } from './modules/export/export.module.js';
import { HabitsModule } from './modules/habits/habits.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { EnvironmentModule } from './modules/environment/environment.module.js';
import { ScorecardModule } from './modules/scorecard/scorecard.module.js';
import { IdentitiesModule } from './modules/identities/identities.module.js';
import { PlansModule } from './modules/plans/plans.module.js';
import { PushModule } from './modules/push/push.module.js';
import { RemindersModule } from './modules/reminders/reminders.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { SlipUpsModule } from './modules/slip-ups/slip-ups.module.js';
import { SyncModule } from './modules/sync/sync.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          genReqId: genRequestId,
          // Never write credentials to the logs.
          redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
          // Platform health probes hit these every few seconds: don't flood the logs.
          autoLogging: { ignore: (req) => /\/(health|ready)$/.test(req.url ?? '') },
          ...(config.get('NODE_ENV', { infer: true }) === 'development' && {
            transport: { target: 'pino-pretty', options: { singleLine: true } },
          }),
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        throttlerOptions({
          perMinute: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }),
          authPerMinute: config.get('RATE_LIMIT_AUTH_PER_MINUTE', { infer: true }),
        }),
    }),
    PrismaModule,
    MailModule,
    HealthModule,
    AuthModule,
    UsersModule,
    IdentitiesModule,
    ContractsModule,
    PeriodicReviewsModule,
    InsightsModule,
    ScorecardModule,
    EnvironmentModule,
    HabitsModule,
    EntriesModule,
    ExportModule,
    PlansModule,
    SlipUpsModule,
    ReviewsModule,
    PushModule,
    RemindersModule,
    SyncModule,
    // Feature modules are added here phase by phase.
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Global guards run in this order: rate limit first (cheap), then authentication.
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
