import type { PushPayload } from '@habit/shared';

/** The browser's subscription, as stored. */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type PushResult = 'sent' | 'gone' | 'failed';

/**
 * Sends one Web Push message. An abstract class so it can be an injection token, and tests can
 * swap in a recorder. `gone` means the browser has unsubscribed (the row should be deleted);
 * `failed` is anything temporary.
 */
export abstract class PushSender {
  /** False when the server has no VAPID keys: reminders and subscriptions are then unavailable. */
  abstract readonly enabled: boolean;
  /** The VAPID public key the browser subscribes with. */
  abstract readonly publicKey: string | null;
  abstract send(target: PushTarget, payload: PushPayload): Promise<PushResult>;
}
