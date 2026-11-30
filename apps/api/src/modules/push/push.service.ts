import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ErrorCode, type PushConfigResponse, type PushSubscriptionRequest } from '@habit/shared';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { PushRepository } from './push.repository.js';
import { PushSender } from './push-sender.js';

@Injectable()
export class PushService {
  constructor(
    private readonly repository: PushRepository,
    private readonly sender: PushSender,
  ) {}

  config(): PushConfigResponse {
    return { enabled: this.sender.enabled, publicKey: this.sender.publicKey };
  }

  register(user: AuthUser, input: PushSubscriptionRequest) {
    if (!this.sender.enabled) {
      throw new ServiceUnavailableException({
        code: ErrorCode.ServiceUnavailable,
        message: 'Reminders are not set up on this server.',
      });
    }
    return this.repository.register(user.id, user.sessionId, input);
  }

  remove(user: AuthUser, id: string): Promise<boolean> {
    return this.repository.delete(user.id, id);
  }
}
