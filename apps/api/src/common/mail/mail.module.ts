import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { LogMailer } from './log-mailer.js';
import { Mailer } from './mailer.js';
import { ResendMailer } from './resend-mailer.js';

@Global()
@Module({
  providers: [
    {
      provide: Mailer,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Mailer => {
        const apiKey = config.get('RESEND_API_KEY', { infer: true });
        if (config.get('EMAIL_PROVIDER', { infer: true }) === 'resend' && apiKey) {
          return new ResendMailer(
            apiKey,
            config.get('EMAIL_FROM', { infer: true }),
            config.get('RESEND_API_URL', { infer: true }),
          );
        }
        return new LogMailer(config.get('NODE_ENV', { infer: true }) !== 'production');
      },
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
