import { expect, test } from '@playwright/test';
import { logIn, newLaptop, PASSWORD, signUp, uniqueEmail } from './helpers.js';

const MAIL_URL = 'http://localhost:3101';
const NEW_PASSWORD = 'a brand new passphrase 42';

interface FakeMessage {
  to: string[];
  subject: string;
  text: string;
}

/** The newest reset link emailed to this address, once it arrives. */
async function resetLinkFor(email: string): Promise<string> {
  let link = '';
  await expect
    .poll(
      async () => {
        const response = await fetch(`${MAIL_URL}/messages?to=${encodeURIComponent(email)}`);
        const messages = (await response.json()) as FakeMessage[];
        link =
          /https?:\/\/\S+\/reset-password\?token=[\w-]+/.exec(messages.at(-1)?.text ?? '')?.[0] ??
          '';
        return link;
      },
      { message: `a reset email for ${email}` },
    )
    .not.toBe('');
  return link;
}

/**
 * Phase 6: forgot password → email → new password. The API sends through its real Resend client
 * to a fake mail server, so the link in the email is the one a person would receive.
 */
test.describe('Password reset', () => {
  test('reset by email, then log in with the new password; every device is signed out', async ({
    page: phone,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);

    // A second device, logged in and showing the app.
    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email);
    await expect(laptop.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

    // The phone logs out and asks for a link.
    await phone.context().clearCookies();
    await phone.goto('/login');
    await phone.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(phone.getByRole('heading', { level: 1, name: 'Forgot password' })).toBeVisible();
    await phone.getByLabel('Email').fill(email);
    await phone.getByRole('button', { name: 'Send reset link' }).click();
    await expect(
      phone.getByText(`If ${email} has an account, a link is on its way.`),
    ).toBeVisible();

    await phone.goto(await resetLinkFor(email));
    await phone.getByLabel('New password').fill(NEW_PASSWORD);
    await phone.getByRole('button', { name: 'Change password' }).click();
    await expect(
      phone.getByText('Your password was changed. Log in with the new one.'),
    ).toBeVisible();

    // The old password no longer works; the new one does.
    await phone.getByLabel('Email').fill(email);
    await phone.getByLabel('Password').fill(PASSWORD);
    await phone.getByRole('button', { name: 'Log in' }).click();
    await expect(phone.getByRole('alert')).toContainText('Email or password is incorrect.');
    await phone.getByLabel('Password').fill(NEW_PASSWORD);
    await phone.getByRole('button', { name: 'Log in' }).click();
    await expect(phone.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

    // The laptop was signed out by the reset.
    await laptop.reload();
    await expect(laptop.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
    await laptopContext.close();
  });

  test('a link works once; the second try offers a new one', async ({ page, browser }) => {
    const email = await signUp(page);
    await page.context().clearCookies();
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    const link = await resetLinkFor(email);

    await page.goto(link);
    await page.getByLabel('New password').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Your password was changed.')).toBeVisible();

    const again = await browser.newPage();
    await again.goto(new URL(link, page.url()).href);
    await again.getByLabel('New password').fill('yet another passphrase 77');
    await again.getByRole('button', { name: 'Change password' }).click();
    await expect(again.getByRole('alert')).toContainText('invalid or has expired');
    await again.getByRole('link', { name: 'Get a new link' }).click();
    await expect(again.getByRole('heading', { level: 1, name: 'Forgot password' })).toBeVisible();
    await again.close();
  });

  test('an address with no account gets the same answer and no email', async ({ page }) => {
    const nobody = uniqueEmail('nobody');
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(nobody);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(
      page.getByText(`If ${nobody} has an account, a link is on its way.`),
    ).toBeVisible();

    await new Promise((resolve) => setTimeout(resolve, 500));
    const response = await fetch(`${MAIL_URL}/messages?to=${encodeURIComponent(nobody)}`);
    expect(await response.json()).toEqual([]);
  });
});
