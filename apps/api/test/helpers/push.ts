import { randomUUID } from 'node:crypto';
import type { PushPayload, PushSubscriptionRequest } from '@habit/shared';
import {
  type PushResult,
  PushSender,
  type PushTarget,
} from '../../src/modules/push/push-sender.js';

/** Keeps every push in memory instead of sending it. Override `PushSender` with it in a test app. */
export class RecordingPushSender extends PushSender {
  enabled = true;
  publicKey: string | null = 'test-vapid-public-key';
  readonly sent: { target: PushTarget; payload: PushPayload }[] = [];
  /** What `send` answers for an endpoint (default `sent`), e.g. `gone` to simulate an unsubscribe. */
  readonly results = new Map<string, PushResult>();

  send(target: PushTarget, payload: PushPayload): Promise<PushResult> {
    const result = this.results.get(target.endpoint) ?? 'sent';
    if (result === 'sent') this.sent.push({ target, payload });
    return Promise.resolve(result);
  }

  to(endpoint: string): PushPayload[] {
    return this.sent.filter((s) => s.target.endpoint === endpoint).map((s) => s.payload);
  }
}

/** A subscription body as a browser would send it. Unique, so tests never share an endpoint. */
export function subscriptionBody(): PushSubscriptionRequest {
  return {
    endpoint: `https://push.example.test/send/${randomUUID()}`,
    keys: { p256dh: 'BPublicKeyFromTheBrowser', auth: 'AuthSecret' },
  };
}
