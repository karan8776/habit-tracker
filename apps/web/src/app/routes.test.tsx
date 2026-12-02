import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { rememberAccount } from '../api/auth-session';
import { authResponse, signedInApi, signedOutApi, testUser } from '../test/mock-api';
import { markWelcomeSeen } from '../lib/welcome';
import { renderApp } from '../test/render-app';

const mainNavs = () => screen.getAllByRole('navigation', { name: 'Main' });

describe('first launch', () => {
  it('starts with the three welcome cards, then Sign up', async () => {
    signedOutApi();
    const { router } = renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome to Habit Tracker' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/welcome');

    expect(await screen.findByRole('heading', { level: 2, name: 'Identity' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Four Laws' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Never miss twice' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
  });

  it('is shown once: the next visit goes to Log in', async () => {
    signedOutApi();
    const first = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Welcome to Habit Tracker' });
    first.unmount();
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('can be left for Log in', async () => {
    signedOutApi();
    renderApp('/welcome');
    await userEvent.click(await screen.findByRole('link', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });
});

describe('when signed out', () => {
  it('shows Log in instead of the app', async () => {
    signedOutApi();
    markWelcomeSeen();
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  it('returns to the page asked for after logging in', async () => {
    const api = signedOutApi({ 'POST /auth/login': { body: authResponse() } });
    const { router } = renderApp('/review');

    await screen.findByRole('heading', { level: 1, name: 'Log in' });
    expect(router.state.location.search).toBe('?next=%2Freview');

    await userEvent.type(screen.getByLabelText('Email'), 'karan@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Weekly review' }),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /auth/login')[0]!.body).toMatchObject({
      email: 'karan@example.com',
      password: 'correct horse battery',
      deviceName: expect.any(String) as string,
    });
  });

  it('never redirects to another site after logging in', async () => {
    signedOutApi({ 'POST /auth/login': { body: authResponse() } });
    const { router } = renderApp('/login?next=//evil.example');
    await userEvent.type(await screen.findByLabelText('Email'), 'karan@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('shows one generic message for wrong credentials', async () => {
    signedOutApi({
      'POST /auth/login': {
        status: 401,
        body: {
          error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' },
        },
      },
    });
    renderApp('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'karan@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });

  it('validates the log in form with the shared schema', async () => {
    const api = signedOutApi();
    renderApp('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/login')).toHaveLength(0);
  });

  it('tells a device it was signed out when its session ended', async () => {
    rememberAccount(testUser); // this device was logged in before
    signedOutApi();
    renderApp('/settings');
    expect(await screen.findByText(/This device was signed out/)).toBeInTheDocument();
  });
});

describe('sign up', () => {
  it('creates the account with this device’s time zone and name, then opens Today', async () => {
    const api = signedOutApi({ 'POST /auth/register': { status: 201, body: authResponse() } });
    renderApp('/signup');

    await userEvent.type(await screen.findByLabelText('Name (optional)'), 'Karan');
    await userEvent.type(screen.getByLabelText('Email'), 'karan@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery');
    expect(screen.getByText('Strong')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    expect(api.callsTo('POST /auth/register')[0]!.body).toEqual({
      name: 'Karan',
      email: 'karan@example.com',
      password: 'correct horse battery',
      deviceName: expect.any(String) as string,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it('applies the password rule before sending anything', async () => {
    const api = signedOutApi();
    renderApp('/signup');
    await userEvent.type(await screen.findByLabelText('Email'), 'karan@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Use at least 10 characters')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/register')).toHaveLength(0);
  });

  it('offers to log in when the email is already registered', async () => {
    signedOutApi({
      'POST /auth/register': {
        status: 409,
        body: {
          error: { code: 'ALREADY_EXISTS', message: 'An account with this email already exists.' },
        },
      },
    });
    renderApp('/signup');
    await userEvent.type(await screen.findByLabelText('Email'), 'karan@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('An account with this email already exists.');
    expect(within(alert).getByRole('link', { name: 'Log in instead' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});

describe('when signed in', () => {
  it('opens on Today with the four main tabs and the sync status', async () => {
    signedInApi();
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    expect(await screen.findByRole('status', { name: 'Sync status: Synced' })).toBeInTheDocument();

    // Rendered twice: bottom tab bar (phones) and sidebar (larger screens).
    expect(mainNavs()).toHaveLength(2);
    for (const nav of mainNavs()) {
      expect(
        within(nav)
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Today', 'Habits', 'Review', 'Settings']);
    }
  });

  it('marks only the current tab as active', async () => {
    signedInApi();
    renderApp('/review');
    await screen.findByRole('heading', { level: 1, name: 'Weekly review' });
    const [firstNav] = mainNavs();
    expect(within(firstNav!).getByRole('link', { name: 'Review' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(firstNav!).getByRole('link', { name: 'Today' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('navigates between tabs', async () => {
    signedInApi();
    const { router } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const [firstNav] = mainNavs();

    // Screens other than Today load on first visit (their own chunk), so they arrive a moment later.
    await userEvent.click(within(firstNav!).getByRole('link', { name: 'Habits' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/habits');

    await userEvent.click(within(firstNav!).getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: /About/ }));
    expect(await screen.findByText('API: healthy')).toBeInTheDocument();
  });

  it('skips Log in and Sign up', async () => {
    signedInApi();
    const { router } = renderApp('/login');
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    expect(router.state.location.pathname).toBe('/');
  });

  it('shows a not-found page for unknown addresses', async () => {
    signedInApi();
    renderApp('/nowhere');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/');
  });

  it('goes to Log in when another device signs this one out', async () => {
    const ended = {
      status: 401,
      body: { error: { code: 'UNAUTHENTICATED', message: 'This device was signed out.' } },
    };
    let refreshes = 0;
    signedInApi({
      // The first refresh (app start) works; after that the session is revoked.
      'POST /auth/refresh': () => (refreshes++ === 0 ? { body: authResponse() } : ended),
      'GET /me/settings': ended,
    });
    const { router } = renderApp('/settings');

    expect(await screen.findByText(/This device was signed out/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('opens at once while the server is slow to answer (waking up, bad connection)', async () => {
    rememberAccount(testUser);
    // The session check never answers: the app must not wait for it.
    signedInApi({ 'POST /auth/refresh': () => new Promise<never>(() => {}) });
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    expect(mainNavs()[0]).toBeInTheDocument();
  });

  it('opens with the remembered account when offline at start-up', async () => {
    rememberAccount(testUser);
    signedInApi({ 'POST /auth/refresh': () => Promise.reject(new TypeError('Failed to fetch')) });
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  });
});
