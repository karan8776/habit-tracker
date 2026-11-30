import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { PushController } from './push.controller.js';
import { PushRepository } from './push.repository.js';
import { PushService } from './push.service.js';
import { PushSender } from './push-sender.js';
import { WebPushSender } from './web-push-sender.js';

/** `/push/*`: this device's reminder subscription. The worker sends through `PushSender`. */
@Module({
  controllers: [PushController],
  providers: [
    PushService,
    PushRepository,
    {
      provide: PushSender,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): PushSender =>
        new WebPushSender({
          subject: config.get('VAPID_SUBJECT', { infer: true }),
          publicKey: config.get('VAPID_PUBLIC_KEY', { infer: true }),
          privateKey: config.get('VAPID_PRIVATE_KEY', { infer: true }),
        }),
    },
  ],
  exports: [PushSender, PushRepository],
})
export class PushModule {}
