import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { rememberedAccount } from '../../api/auth-session';
import { hapticsEnabled, setHapticsEnabled } from '../../lib/haptics';
import { signedInApi, testSessions, testUser } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';

const forbidden = (path: string) => ({
  status: 403,
  body: {
    error: {
      code: 'INVALID_CREDENTIALS',
      message: 'That password is incorrect.',
      details: [{ path, issue: 'Incorrect password' }],
    },
  },
});

/** A settings sub-page (docs/08-mobile-app-experience.md §4.8), once it has loaded. */
async function openSettings(page: 'preferences' | 'account' = 'preferences') {
  const view = renderApp(`/settings/${page}`);
  if (page === 'preferences') await screen.findByRole('radio', { name: 'Monday' });
  else await screen.findByRole('button', { name: 'Edit profile' });
  return view;
}

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('Settings', () => {
  it('lists every setting one tap from the Settings tab', async () => {
    signedInApi();
    renderApp('/settings');
    const list = await screen.findByRole('list', { name: 'Settings' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/settings/account',
      '/settings/devices',
      '/settings/preferences',
      '/settings/notifications',
      '/settings/data',
    ]);
    expect(await within(list).findByText('System')).toBeInTheDocument();
  });
});

describe('Settings → Preferences', () => {
  it('saves a change straight away and applies the theme', async () => {
    const api = signedInApi();
    await openSettings();

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked(); // optimistic

    await waitFor(() => expect(api.callsTo('PATCH /me/settings')).toHaveLength(1));
    expect(api.callsTo('PATCH /me/settings')[0]!.body).toEqual({ theme: 'dark' });
    await waitFor(() => expect(document.documentElement.dataset['theme']).toBe('dark'));
    expect(await screen.findByRole('status', { name: 'Sync status: Synced' })).toBeInTheDocument();
  });

  it('turns haptic feedback off on this device', async () => {
    signedInApi();
    await openSettings();
    const haptics = screen.getByRole('switch', { name: /Haptic feedback/ });
    expect(haptics).toBeChecked();
    await userEvent.click(haptics);
    expect(haptics).not.toBeChecked();
    expect(hapticsEnabled()).toBe(false);
    setHapticsEnabled(true);
  });

  it('sends only the field that changed', async () => {
    const api = signedInApi();
    await openSettings();

    await userEvent.click(screen.getByRole('radio', { name: 'Sunday' }));
    await userEvent.selectOptions(screen.getByLabelText('Weekly review day'), 'Friday');

    await waitFor(() => expect(api.callsTo('PATCH /me/settings')).toHaveLength(2));
    expect(api.callsTo('PATCH /me/settings').map((call) => call.body)).toEqual([
      { weekStartsOn: 0 },
      { reviewDay: 5 },
    ]);
  });

  it('queues changes while offline and sends them in order when back online', async () => {
    const api = signedInApi();
    await openSettings();

    setOnline(false);
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Sunday' }));

    expect(
      await screen.findByRole('status', { name: 'Sync status: Offline · 2 changes waiting' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(api.callsTo('PATCH /me/settings')).toHaveLength(0);

    setOnline(true);
    expect(await screen.findByRole('status', { name: 'Sync status: Synced' })).toBeInTheDocument();
    expect(api.callsTo('PATCH /me/settings').map((call) => call.body)).toEqual([
      { theme: 'light' },
      { weekStartsOn: 0 },
    ]);
  });

  it('reports a change the server rejects and shows the saved value again', async () => {
    signedInApi({
      'PATCH /me/settings': {
        status: 400,
        body: { error: { code: 'VALIDATION_FAILED', message: 'Expected an IANA time zone' } },
      },
    });
    await openSettings();

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Preferences couldn’t be saved: Expected an IANA time zone',
    );
    await waitFor(() => expect(screen.getByRole('radio', { name: 'System' })).toBeChecked());

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Settings → Account', () => {
  it('shows the profile and edits the name', async () => {
    const api = signedInApi({
      'PATCH /me': ({ body }) => ({ body: { ...testUser, ...(body as object) } }),
    });
    await openSettings('account');
    expect(screen.getByText(testUser.email)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    const name = screen.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Karan M');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(api.callsTo('PATCH /me')[0]!.body).toEqual({ name: 'Karan M' });
    expect(screen.getByText('Karan M')).toBeInTheDocument();
    expect(rememberedAccount()?.name).toBe('Karan M');
  });

  it('asks for the password to change the email, and shows a wrong one on the field', async () => {
    const api = signedInApi({ 'PATCH /me': forbidden('currentPassword') });
    await openSettings('account');

    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    const email = screen.getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Password is required')).toBeInTheDocument();
    expect(api.callsTo('PATCH /me')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Current password'), 'wrong password');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('That password is incorrect.')).toBeInTheDocument();
    expect(api.callsTo('PATCH /me')[0]!.body).toEqual({
      email: 'new@example.com',
      currentPassword: 'wrong password',
    });
  });

  it('changes the password', async () => {
    const api = signedInApi({ 'POST /auth/password/change': { status: 204 } });
    await openSettings('account');

    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await userEvent.type(screen.getByLabelText('Current password'), 'old password');
    await userEvent.type(screen.getByLabelText('New password'), 'a brand new password');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(
      await screen.findByText('Password changed. Your other devices were signed out.'),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /auth/password/change')[0]!.body).toEqual({
      currentPassword: 'old password',
      newPassword: 'a brand new password',
    });
  });

  it('logs out and removes the account from the device', async () => {
    const api = signedInApi();
    const { router } = await openSettings('account');

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByText('You’re logged out.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
    expect(rememberedAccount()).toBeNull();
  });

  it('warns before logging out with changes that haven’t synced', async () => {
    signedInApi();
    const { router } = await openSettings();
    setOnline(false);
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    await act(() => router.navigate('/settings/account'));
    await screen.findByRole('button', { name: 'Edit profile' });

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(screen.getByText(/1 change hasn’t synced yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  it('disables online-only actions while offline', async () => {
    signedInApi();
    await openSettings('account');
    setOnline(false);
    expect(await screen.findAllByText('Available when online')).not.toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Edit profile' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete account…' })).toBeDisabled();
  });
});

describe('Settings → Delete account', () => {
  it('needs the right password, then deletes everything and shows Log in', async () => {
    let attempts = 0;
    const api = signedInApi({
      'DELETE /me': () => (attempts++ === 0 ? forbidden('password') : { status: 204 }),
    });
    const { router } = await openSettings('account');

    await userEvent.click(screen.getByRole('button', { name: 'Delete account…' }));
    const password = screen.getByLabelText('Enter your password to confirm');
    await userEvent.type(password, 'wrong password');
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(await screen.findByText('That password is incorrect.')).toBeInTheDocument();

    await userEvent.clear(password);
    await userEvent.type(password, 'correct horse battery');
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));

    expect(
      await screen.findByText('Your account and all of its data were deleted.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(api.callsTo('DELETE /me').map((call) => call.body)).toEqual([
      { password: 'wrong password' },
      { password: 'correct horse battery' },
    ]);
    expect(rememberedAccount()).toBeNull();
  });
});

describe('Settings → Devices', () => {
  it('lists the devices with this one first, and signs another one out', async () => {
    let sessions = testSessions;
    const api = signedInApi({
      'GET /auth/sessions': () => ({ body: { items: sessions } }),
      [`DELETE /auth/sessions/${testSessions[1]!.id}`]: () => {
        sessions = sessions.filter((session) => session.current);
        return { status: 204 };
      },
    });
    renderApp('/settings/devices');

    const list = await screen.findByRole('list', { name: 'Logged-in devices' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Chrome on Android');
    expect(items[0]).toHaveTextContent('This device');
    expect(within(items[0]!).queryByRole('button')).not.toBeInTheDocument();
    expect(items[1]).toHaveTextContent('Firefox on Windows');

    await userEvent.click(
      within(items[1]!).getByRole('button', { name: /Sign out Firefox on Windows/ }),
    );

    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    expect(api.callsTo(`DELETE /auth/sessions/${testSessions[1]!.id}`)).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '1 device logged in' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Sign out all other devices' }),
    ).not.toBeInTheDocument();
  });

  it('signs out all other devices', async () => {
    const api = signedInApi({ 'DELETE /auth/sessions': { status: 204 } });
    renderApp('/settings/devices');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Sign out all other devices' }),
    );
    await waitFor(() => expect(api.callsTo('DELETE /auth/sessions')).toHaveLength(1));
  });
});
