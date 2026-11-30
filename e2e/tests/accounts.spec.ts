import { expect, test } from '@playwright/test';
import {
  logIn,
  newLaptop,
  openSettings,
  PASSWORD,
  returnToTab,
  signUp,
  syncStatus,
  uniqueEmail,
} from './helpers.js';

/**
 * Phase 1 "done when" (docs/05-roadmap.md): a user signs up on one browser, logs in on a second
 * browser context, and a setting changed on one shows on the other after focus.
 * A revoked device is logged out.
 */
test.describe('Accounts & sync across devices', () => {
  test('sign up on the phone, log in on the laptop, and a setting syncs on focus', async ({
    page: phone,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);

    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email, '/settings/preferences');
    await expect(laptop.getByRole('heading', { level: 1, name: 'Preferences' })).toBeVisible();
    await expect(laptop.getByRole('radio', { name: 'Monday' })).toBeChecked();

    // Change preferences on the phone.
    await openSettings(phone, 'Preferences');
    await phone.getByRole('radio', { name: 'Sunday' }).check();
    await phone.getByLabel('Weekly review day').selectOption({ label: 'Saturday' });
    await expect(syncStatus(phone, 'Synced')).toBeVisible();

    // The laptop shows them as soon as the user comes back to it.
    await returnToTab(laptop);
    await expect(laptop.getByRole('radio', { name: 'Sunday' })).toBeChecked();
    await expect(laptop.getByLabel('Weekly review day')).toHaveValue('6');

    // And after a full reload, from the server.
    await laptop.reload();
    await expect(laptop.getByRole('radio', { name: 'Sunday' })).toBeChecked();

    await laptopContext.close();
  });

  test('a device signed out from another one is sent to Log in', async ({
    page: phone,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);
    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email);
    await expect(laptop.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

    // The phone sees both devices and signs the laptop out.
    await phone.goto('/settings/devices');
    const devices = phone.getByRole('list', { name: 'Logged-in devices' });
    await expect(devices.getByRole('listitem')).toHaveCount(2);
    await expect(devices.getByRole('listitem').filter({ hasText: 'This device' })).toHaveCount(1);
    await devices.getByRole('button', { name: /^Sign out Firefox on Windows/ }).click();
    await expect(devices.getByRole('listitem')).toHaveCount(1);

    // The laptop is logged out on its next request.
    await returnToTab(laptop);
    await expect(laptop).toHaveURL(/\/login/);
    await expect(laptop.getByText(/This device was signed out/)).toBeVisible();

    // Logging in again works.
    await logIn(laptop, email);
    await expect(laptop.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await laptopContext.close();
  });

  test('a change made offline is queued, then synced once back online', async ({
    page: phone,
    context,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);
    await openSettings(phone, 'Preferences');
    await expect(syncStatus(phone, 'Synced')).toBeVisible();

    await context.setOffline(true);
    await phone.getByRole('radio', { name: 'Dark' }).check();
    await expect(syncStatus(phone, 'Offline · 1 change waiting')).toBeVisible();
    await expect(phone.locator('html')).toHaveAttribute('data-theme', 'dark');
    // Online-only actions are off: Account is one tap away, offline too.
    await phone.getByRole('link', { name: 'Back to Settings' }).click();
    await phone
      .getByRole('list', { name: 'Settings' })
      .getByRole('link', { name: 'Account' })
      .click();
    await expect(phone.getByRole('button', { name: 'Edit profile' })).toBeDisabled();

    await context.setOffline(false);
    await expect(syncStatus(phone, 'Synced')).toBeVisible();

    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email, '/settings/preferences');
    await expect(laptop.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(laptop.locator('html')).toHaveAttribute('data-theme', 'dark');
    await laptopContext.close();
  });

  test('log out, then delete the account for good', async ({ page }) => {
    const email = await signUp(page, uniqueEmail('delete'));
    await openSettings(page, 'Account');
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByText('You’re logged out.')).toBeVisible();

    await logIn(page, email, '/login?next=%2Fsettings%2Faccount');
    await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete account…' }).click();
    await page.getByLabel('Enter your password to confirm').fill(PASSWORD);
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page.getByText('Your account and all of its data were deleted.')).toBeVisible();

    await logIn(page, email);
    await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.');
  });
});
