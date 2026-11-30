import { useEffect, useState } from 'react';
import { registerPushSubscription, removePushSubscription, usePushConfig } from '../../api/push';
import { useOnline } from '../../api/online';
import { Notice } from '../../components/Notice';
import { Skeleton } from '../../components/Skeleton';
import { Switch } from '../../components/Switch';
import { useToast } from '../../components/toast-context';
import { isIos } from '../../lib/install';
import {
  disablePush,
  enablePush,
  isSubscribed,
  notificationPermission,
  pushSupported,
} from '../../lib/push';

type DeviceState = 'checking' | 'on' | 'off';

/**
 * Push reminders for this device (docs/02-architecture.md §7). The browser decides whether it can
 * do this at all, so the screen explains each way it can't: an old browser, an iPhone that hasn't
 * installed the app, a refused permission, or a server without reminders set up.
 */
export function NotificationsSection() {
  const config = usePushConfig();
  const online = useOnline();
  const toast = useToast();
  const supported = pushSupported();
  const [device, setDevice] = useState<DeviceState>('checking');
  const [blocked, setBlocked] = useState(() => supported && notificationPermission() === 'denied');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    void isSubscribed().then((subscribed) => {
      if (!cancelled) setDevice(subscribed ? 'on' : 'off');
    });
    return () => {
      cancelled = true;
    };
  }, [supported]);

  // The switch re-saves an existing subscription, so it follows the account signed in now.
  const publicKey = config.data?.publicKey;
  useEffect(() => {
    if (device !== 'on' || !publicKey || !online || notificationPermission() !== 'granted') return;
    void enablePush(publicKey, registerPushSubscription).catch((failure: unknown) =>
      console.warn('Could not refresh the reminder subscription', failure),
    );
  }, [device, publicKey, online]);

  if (!supported) {
    return (
      <Notice tone="info">
        {isIos()
          ? 'On iPhone and iPad, reminders work once the app is on your Home Screen (iOS 16.4 or newer). Tap Share, then “Add to Home Screen”, open the app from there and come back here.'
          : 'This browser can’t show reminders. Try the latest Chrome, Edge, Firefox or Safari.'}
      </Notice>
    );
  }
  if (config.isPending || device === 'checking') {
    return (
      <div role="status" aria-label="Loading reminders">
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (config.isError) {
    return (
      <Notice tone="warning">
        Couldn’t check whether reminders are available.{' '}
        <button
          type="button"
          onClick={() => void config.refetch()}
          className="press font-medium text-brand underline underline-offset-4"
        >
          Try again
        </button>
      </Notice>
    );
  }
  if (!config.data.enabled || !config.data.publicKey) {
    return (
      <Notice tone="info">
        Reminders aren’t set up on this server yet, so there’s nothing to turn on.
      </Notice>
    );
  }
  const key = config.data.publicKey;

  const toggle = async (next: boolean) => {
    setError(undefined);
    setBusy(true);
    try {
      if (next) {
        const result = await enablePush(key, registerPushSubscription);
        if (!result.ok) {
          setBlocked(true);
          return;
        }
        setDevice('on');
        toast.show({ message: 'Reminders are on for this device.' });
      } else {
        await disablePush(registerPushSubscription, removePushSubscription);
        setDevice('off');
        toast.show({ message: 'Reminders are off for this device.' });
      }
    } catch (failure) {
      console.warn('Could not change reminders', failure);
      setError(
        failure instanceof Error && failure.message.includes('background service')
          ? failure.message
          : 'Couldn’t change reminders. Check your connection and try again.',
      );
      setDevice(await isSubscribed().then((subscribed) => (subscribed ? 'on' : 'off')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      {blocked && device !== 'on' && (
        <Notice tone="warning">
          Notifications are blocked for this site. Allow them in your browser or phone settings,
          then come back and turn reminders on.
        </Notice>
      )}
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <Switch
          label="Habit reminders on this device"
          description="A nudge at each habit’s time if you haven’t checked in yet, and one on your review day at 6 pm. Each device is set up on its own."
          checked={device === 'on'}
          disabled={busy || !online || (blocked && device !== 'on')}
          onCheckedChange={(next) => void toggle(next)}
        />
      </div>
      {!online && <p className="px-4 text-sm text-ink-muted">Available when online</p>}
    </div>
  );
}
