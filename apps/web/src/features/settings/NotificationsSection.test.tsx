import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';

const ENDPOINT = 'https://push.example.test/abc';
const PUBLIC_KEY =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const SWITCH = 'Habit reminders on this device';

/** The parts of the browser that Web Push needs, as a phone with notifications would have them. */
function stubBrowserPush({
  permission = 'default',
  subscribed = false,
  answer = 'granted',
}: {
  permission?: NotificationPermission;
  subscribed?: boolean;
  answer?: NotificationPermission;
} = {}) {
  let current: typeof subscription | null = null;
  const subscription = {
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'key', auth: 'secret' } }),
    unsubscribe: vi.fn(() => {
      current = null;
      return Promise.resolve(true);
    }),
  };
  if (subscribed) current = subscription;
  const pushManager = {
    getSubscription: vi.fn(() => Promise.resolve(current)),
    subscribe: vi.fn(() => {
      current = subscription;
      return Promise.resolve(subscription);
    }),
  };
  const notification = {
    permission,
    requestPermission: vi.fn(() => {
      notification.permission = answer;
      return Promise.resolve(answer);
    }),
  };
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager }) },
  });
  return { pushManager, notification, subscription };
}

const serverWith = (config: { enabled: boolean; publicKey: string | null }) =>
  signedInApi({
    'GET /push/config': { body: config },
    'POST /push/subscriptions': {
      status: 201,
      body: { id: '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e' },
    },
    'DELETE /push/subscriptions/:id': { status: 204 },
  });
const enabledServer = () => serverWith({ enabled: true, publicKey: PUBLIC_KEY });

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('Settings → Reminders', () => {
  it('is listed in Settings', async () => {
    enabledServer();
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('link', { name: /Reminders/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Reminders' })).toBeInTheDocument();
  });

  it('turns reminders on: asks permission, subscribes with the server key, saves it', async () => {
    const browser = stubBrowserPush();
    const api = enabledServer();
    renderApp('/settings/notifications');

    const toggle = await screen.findByRole('switch', { name: new RegExp(SWITCH) });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: new RegExp(SWITCH) })).toBeChecked(),
    );
    expect(browser.notification.requestPermission).toHaveBeenCalledTimes(1);
    expect(browser.pushManager.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true }),
    );
    expect(api.callsTo('POST /push/subscriptions')[0]!.body).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: 'key', auth: 'secret' },
    });
    expect(await screen.findByText('Reminders are on for this device.')).toBeInTheDocument();
  });

  it('does not ask for permission just by opening the screen', async () => {
    const browser = stubBrowserPush();
    enabledServer();
    renderApp('/settings/notifications');
    await screen.findByRole('switch', { name: new RegExp(SWITCH) });
    expect(browser.notification.requestPermission).not.toHaveBeenCalled();
  });

  it('turns reminders off: removes the subscription from the server and the browser', async () => {
    const browser = stubBrowserPush({ permission: 'granted', subscribed: true });
    const api = enabledServer();
    renderApp('/settings/notifications');

    const toggle = await screen.findByRole('switch', { name: new RegExp(SWITCH) });
    await waitFor(() => expect(toggle).toBeChecked());
    await userEvent.click(toggle);

    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(api.callsTo('DELETE /push/subscriptions/:id')).toHaveLength(1);
    expect(browser.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Reminders are off for this device.')).toBeInTheDocument();
  });

  it('hands an existing subscription to the signed-in account', async () => {
    stubBrowserPush({ permission: 'granted', subscribed: true });
    const api = enabledServer();
    renderApp('/settings/notifications');
    await waitFor(() => expect(api.callsTo('POST /push/subscriptions')).toHaveLength(1));
  });

  it('explains a refused permission and sends nothing to the server', async () => {
    stubBrowserPush({ answer: 'denied' });
    const api = enabledServer();
    renderApp('/settings/notifications');
    await userEvent.click(await screen.findByRole('switch', { name: new RegExp(SWITCH) }));

    expect(await screen.findByText(/Notifications are blocked for this site/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: new RegExp(SWITCH) })).toBeDisabled();
    expect(api.callsTo('POST /push/subscriptions')).toHaveLength(0);
  });

  it('shows blocked notifications up front', async () => {
    stubBrowserPush({ permission: 'denied' });
    enabledServer();
    renderApp('/settings/notifications');
    expect(await screen.findByText(/Notifications are blocked for this site/)).toBeInTheDocument();
  });

  it('says so when the server has no reminders set up', async () => {
    stubBrowserPush();
    serverWith({ enabled: false, publicKey: null });
    renderApp('/settings/notifications');
    expect(await screen.findByText(/Reminders aren’t set up on this server/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('says so when the browser has no push support', async () => {
    enabledServer();
    renderApp('/settings/notifications');
    expect(await screen.findByText(/This browser can’t show reminders/)).toBeInTheDocument();
  });

  it('tells an iPhone user to add the app to the Home Screen first', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
    );
    enabledServer();
    renderApp('/settings/notifications');
    expect(await screen.findByText(/Add to Home Screen/)).toBeInTheDocument();
  });

  it('keeps the switch honest when saving fails: it stays off and the browser is left clean', async () => {
    const browser = stubBrowserPush();
    signedInApi({
      'GET /push/config': { body: { enabled: true, publicKey: PUBLIC_KEY } },
      'POST /push/subscriptions': {
        status: 503,
        body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Reminders are not set up.' } },
      },
    });
    renderApp('/settings/notifications');
    await userEvent.click(await screen.findByRole('switch', { name: new RegExp(SWITCH) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t change reminders');
    expect(screen.getByRole('switch', { name: new RegExp(SWITCH) })).not.toBeChecked();
    expect(browser.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
