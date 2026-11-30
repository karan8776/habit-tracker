import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { rememberAccount } from '../../api/auth-session';
import { signedInApi, signedOutApi, testUser } from '../../test/mock-api';
import { renderApp } from '../../test/render-app';

const apiError = (status: number, code: string, message: string) => ({
  status,
  body: { error: { code, message } },
});

describe('forgot password', () => {
  it('is reached from Log in', async () => {
    signedOutApi();
    renderApp('/login');
    await userEvent.click(await screen.findByRole('link', { name: 'Forgot password?' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Forgot password' }),
    ).toBeInTheDocument();
  });

  it('asks for a link and confirms without saying whether the account exists', async () => {
    const api = signedOutApi({ 'POST /auth/password/forgot': { status: 204 } });
    renderApp('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'karan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText(/If/)).toHaveTextContent(
      'If karan@example.com has an account, a link is on its way.',
    );
    expect(api.callsTo('POST /auth/password/forgot')[0]!.body).toEqual({
      email: 'karan@example.com',
    });
  });

  it('validates the email with the shared schema before calling the API', async () => {
    const api = signedOutApi();
    renderApp('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/password/forgot')).toHaveLength(0);
  });

  it('says so when it is rate limited', async () => {
    signedOutApi({
      'POST /auth/password/forgot': apiError(429, 'RATE_LIMITED', 'Too many requests'),
    });
    renderApp('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'karan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
  });
});

describe('reset password', () => {
  const type = async (password: string) => {
    await userEvent.type(await screen.findByLabelText('New password'), password);
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  };

  it('sends the token from the link with the new password, then goes to Log in', async () => {
    const api = signedOutApi({ 'POST /auth/password/reset': { status: 204 } });
    const { router } = renderApp('/reset-password?token=abc123');
    await type('a brand new passphrase');

    expect(
      await screen.findByText('Your password was changed. Log in with the new one.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(api.callsTo('POST /auth/password/reset')[0]!.body).toEqual({
      token: 'abc123',
      newPassword: 'a brand new passphrase',
    });
  });

  it('refuses a short password without calling the API', async () => {
    const api = signedOutApi();
    renderApp('/reset-password?token=abc123');
    await type('short');
    expect(await screen.findByLabelText('New password')).toBeInvalid();
    expect((await screen.findAllByText(/Use at least 10 characters/)).length).toBeGreaterThan(0);
    expect(api.callsTo('POST /auth/password/reset')).toHaveLength(0);
  });

  it('offers a new link when this one is expired or used', async () => {
    signedOutApi({
      'POST /auth/password/reset': apiError(
        400,
        'INVALID_RESET_TOKEN',
        'This reset link is invalid or has expired. Ask for a new one.',
      ),
    });
    renderApp('/reset-password?token=old');
    await type('a brand new passphrase');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('invalid or has expired');
    expect(screen.getByRole('link', { name: 'Get a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('explains a link with no token', async () => {
    signedOutApi();
    renderApp('/reset-password');
    expect(await screen.findByText(/This link is incomplete/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ask for a new one' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });

  it('opens even on a device that is still logged in, and logs it out afterwards', async () => {
    rememberAccount(testUser);
    const api = signedInApi({
      'POST /auth/password/reset': { status: 204 },
      'POST /auth/logout': { status: 204 },
    });
    renderApp('/reset-password?token=abc123');
    await type('a brand new passphrase');

    expect(
      await screen.findByText('Your password was changed. Log in with the new one.'),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /auth/logout')).toHaveLength(1);
  });
});
