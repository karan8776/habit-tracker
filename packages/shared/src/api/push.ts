import { z } from 'zod';

/* Web Push (docs/06-api-and-sync.md §2.9). The browser makes the subscription; the API stores it
   so the worker can send reminders to this device. */

/** The shape of `PushSubscription.toJSON()` in the browser, as the API accepts it. */
export const PushSubscriptionRequestSchema = z.object({
  /** The push service's address for this browser. Always HTTPS. */
  endpoint: z
    .url({ error: 'Enter a valid push endpoint' })
    .max(2048)
    .refine((value) => value.startsWith('https://'), 'The push endpoint must use HTTPS'),
  keys: z.object({
    /** The browser's public key (base64url). Messages are encrypted to it. */
    p256dh: z.string().min(1).max(256),
    /** The shared secret (base64url). */
    auth: z.string().min(1).max(128),
  }),
});

export type PushSubscriptionRequest = z.infer<typeof PushSubscriptionRequestSchema>;

/** `POST /push/subscriptions`: `201` for a new device, `200` when this browser was already known. */
export const PushSubscriptionResponseSchema = z.object({ id: z.uuid() });

export type PushSubscriptionResponse = z.infer<typeof PushSubscriptionResponseSchema>;

export const PushSubscriptionIdParamsSchema = z.object({
  id: z.uuid({ error: 'Unknown subscription' }),
});

/**
 * `GET /push/config`. `enabled` is false when the server has no VAPID keys (reminders are then
 * unavailable and the app hides the switch). `publicKey` is the VAPID public key, base64url,
 * for `pushManager.subscribe({ applicationServerKey })`.
 */
export const PushConfigResponseSchema = z.object({
  enabled: z.boolean(),
  publicKey: z.string().nullable(),
});

export type PushConfigResponse = z.infer<typeof PushConfigResponseSchema>;

/** What the worker sends and the service worker shows. Kept small: push services cap the size. */
export const PushPayloadSchema = z.object({
  title: z.string().min(1).max(120),
  body: z.string().max(240),
  /** A path in the web app, opened when the notification is tapped. */
  url: z.string().startsWith('/'),
  /** Replaces an earlier notification with the same tag instead of stacking. */
  tag: z.string().max(120),
});

export type PushPayload = z.infer<typeof PushPayloadSchema>;
