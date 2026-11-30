import { Injectable, Logger } from '@nestjs/common';
import type { PushPayload } from '@habit/shared';
// Named imports: web-push is CommonJS, and Node's ESM loader gives it no default export.
import { sendNotification } from 'web-push';
import { type PushResult, PushSender, type PushTarget } from './push-sender.js';

/** A push service that doesn't answer in this long counts as down for this attempt. */
const TIMEOUT_MS = 10_000;
/** Push services keep an undelivered message this long (a phone that is off), then drop it. */
const TTL_SECONDS = 60 * 60;

/** Sends with the `web-push` library, signed with the server's VAPID keys. */
@Injectable()
export class WebPushSender extends PushSender {
  private readonly logger = new Logger('Push');
  readonly enabled: boolean;
  readonly publicKey: string | null;
  private readonly vapid: { subject: string; publicKey: string; privateKey: string } | null;

  constructor(vapid: { subject: string; publicKey?: string; privateKey?: string }) {
    super();
    if (vapid.publicKey && vapid.privateKey) {
      this.vapid = {
        subject: vapid.subject,
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      };
      this.enabled = true;
      this.publicKey = vapid.publicKey;
    } else {
      this.vapid = null;
      this.enabled = false;
      this.publicKey = null;
    }
  }

  async send(target: PushTarget, payload: PushPayload): Promise<PushResult> {
    if (!this.vapid) return 'failed';
    try {
      await sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(payload),
        {
          vapidDetails: this.vapid,
          TTL: TTL_SECONDS,
          urgency: 'normal',
          timeout: TIMEOUT_MS,
        },
      );
      return 'sent';
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      // 404 / 410: the browser has unsubscribed or the subscription expired. It will never work again.
      if (status === 404 || status === 410) return 'gone';
      this.logger.warn(
        `Push to ${new URL(target.endpoint).host} failed (${status ?? 'no response'}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return 'failed';
    }
  }
}
