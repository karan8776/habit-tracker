import type { PushSubscriptionRequest } from '@habit/shared';
import { PushSubscriptionRequestSchema } from '@habit/shared';

/* Web Push on this device (docs/02-architecture.md §7). The browser makes the subscription and the
   API stores it; the worker sends the reminders and public/push-sw.js shows them. */

/** Everything Web Push needs: a service worker, the Push API and notifications. */
export function pushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export type NotificationPermissionState = 'default' | 'granted' | 'denied';

export const notificationPermission = (): NotificationPermissionState =>
  typeof Notification === 'undefined' ? 'denied' : Notification.permission;

/** The VAPID key arrives as base64url; the browser wants bytes. */
export function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4))
    .replaceAll('-', '+')
    .replaceAll('_', '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/**
 * The app's service worker, once it is running. `ready` never settles when none is registered
 * (the development server), so this gives up after a few seconds instead of hanging forever.
 */
async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(new Error('The app’s background service is not running yet. Reload and try again.')),
      SERVICE_WORKER_WAIT_MS,
    );
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const SERVICE_WORKER_WAIT_MS = 4000;

async function currentSubscription(): Promise<PushSubscription | null> {
  return (await serviceWorkerRegistration()).pushManager.getSubscription();
}

/** Is this browser subscribed? (It may not be this account's: see `enablePush`.) */
export async function isSubscribed(): Promise<boolean> {
  if (!pushSupported()) return false;
  try {
    return (await currentSubscription()) !== null;
  } catch {
    return false;
  }
}

export type EnableResult = { ok: true; id: string } | { ok: false; reason: 'denied' };

/**
 * Asks for permission (only when the person flips the switch, never on load), subscribes, and
 * saves the subscription. Calling it again for an already subscribed browser just re-saves it,
 * which also hands it to the account that is signed in now.
 */
export async function enablePush(
  publicKey: string,
  save: (body: PushSubscriptionRequest) => Promise<string>,
): Promise<EnableResult> {
  const permission =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'denied' };

  const registration = await serviceWorkerRegistration();
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToBytes(publicKey),
    }));
  let id: string;
  try {
    id = await save(PushSubscriptionRequestSchema.parse(subscription.toJSON()));
  } catch (error) {
    // A subscription the server doesn't know would look "on" here but never get a reminder.
    if (!existing) await subscription.unsubscribe().catch(() => undefined);
    throw error;
  }
  return { ok: true, id };
}

/**
 * Stops reminders here: removes the subscription from the server (saving it again first gives its
 * id, so this works even if the id was never kept), then from the browser.
 */
export async function disablePush(
  save: (body: PushSubscriptionRequest) => Promise<string>,
  remove: (id: string) => Promise<void>,
): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  try {
    await remove(await save(PushSubscriptionRequestSchema.parse(subscription.toJSON())));
  } finally {
    await subscription.unsubscribe();
  }
}

/** On log out: drop the browser's subscription so the next account starts clean. Never throws. */
export async function forgetPushSubscription(): Promise<void> {
  try {
    if (pushSupported()) await (await currentSubscription())?.unsubscribe();
  } catch (error) {
    console.warn('Could not remove the push subscription', error);
  }
}
