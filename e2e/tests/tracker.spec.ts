import { expect, type Page, test } from '@playwright/test';
import {
  createBuildHabit,
  logIn,
  mainNav,
  newLaptop,
  returnToTab,
  signUp,
  syncStatus,
  waitUntilSavedOnDevice,
} from './helpers.js';

/**
 * Phase 3 "done when" (docs/05-roadmap.md): the Module 2 acceptance criteria
 * (docs/modules/02-tracker.md §7) in a real browser, against the real API and database.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const checkRead = (page: Page) => page.getByRole('button', { name: 'Mark Read done' });
const toasts = (page: Page) => page.getByRole('region', { name: 'Notifications' });

async function openToday(page: Page): Promise<void> {
  await mainNav(page).getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await expect(checkRead(page)).toBeVisible();
}

test.describe('Tracker', () => {
  test('check in, miss a day, see “never miss twice”, and recover', async ({ page }) => {
    const now = Date.now();
    // The device's clock starts two days ago (and runs on from there), so the habit starts then.
    await page.clock.install({ time: now - 2 * DAY_MS });
    await signUp(page);
    await createBuildHabit(page);
    await openToday(page);

    await checkRead(page).click();
    await expect(checkRead(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(toasts(page).getByText('🔥 1 · +1 vote for I am a reader')).toBeVisible();
    await expect(syncStatus(page, 'Synced')).toBeVisible();

    // A whole day goes by without a check-in; the user comes back to the app today.
    await page.clock.setSystemTime(now);
    await returnToTab(page);
    const banner = page.getByRole('region', { name: 'Never miss twice: Read' });
    await expect(banner).toContainText(
      'You missed “Read” yesterday. Do the 2-minute version today: Read one page.',
    );
    await expect(checkRead(page)).toHaveAttribute('aria-pressed', 'false');

    await banner.getByRole('button', { name: 'Do the 2-minute version of Read' }).click();
    await expect(banner).toBeHidden();
    await expect(page.getByText('2-minute version logged')).toBeVisible();
    await expect(syncStatus(page, 'Synced')).toBeVisible();

    // It's on the server: after a reload, and in the habit's stats.
    await page.reload();
    await expect(page.getByText('2-minute version logged')).toBeVisible();
    await expect(page.getByRole('region', { name: /Never miss twice/ })).toBeHidden();
    await page.getByRole('link', { name: 'Read', exact: true }).click();
    await expect(
      page
        .getByText('Recovery rate')
        .locator('..')
        .getByText('1 of 1 misses followed by a completion'),
    ).toBeVisible();
  });

  test('two devices: a check-in on one shows on the other when it regains focus', async ({
    page: phone,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);
    await createBuildHabit(phone);

    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email);
    await expect(checkRead(laptop)).toHaveAttribute('aria-pressed', 'false');

    await openToday(phone);
    await checkRead(phone).click();
    await expect(syncStatus(phone, 'Synced')).toBeVisible();

    await returnToTab(laptop);
    await expect(checkRead(laptop)).toHaveAttribute('aria-pressed', 'true');
    await expect(laptop.getByText(/All 1 done today/)).toBeVisible();

    // And the other way: undo on the laptop, the phone follows.
    await checkRead(laptop).click();
    await expect(checkRead(laptop)).toHaveAttribute('aria-pressed', 'false');
    await expect(syncStatus(laptop, 'Synced')).toBeVisible();
    await returnToTab(phone);
    await expect(checkRead(phone)).toHaveAttribute('aria-pressed', 'false');
    await laptopContext.close();
  });

  test('offline: a check-in is queued, survives a reload, and syncs once back online', async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    const email = await signUp(page);
    await createBuildHabit(page);
    await openToday(page);
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    // The service worker has cached the app shell, so the app opens without a connection.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/entries/'))
        sent.push(request.url());
    });

    await context.setOffline(true);
    await checkRead(page).click();
    await expect(checkRead(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(syncStatus(page, 'Offline · 1 change waiting')).toBeVisible();

    // Closing and reopening the app offline keeps the check-in, on screen and in the queue.
    await waitUntilSavedOnDevice(page, { changes: 1, queries: ['habits', 'entries'] });
    await page.reload();
    await expect(checkRead(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(syncStatus(page, 'Offline · 1 change waiting')).toBeVisible();
    expect(sent).toEqual([]);

    await context.setOffline(false);
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    expect(sent).toHaveLength(1);

    // Another device sees exactly one check-in.
    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email);
    await expect(checkRead(laptop)).toHaveAttribute('aria-pressed', 'true');
    await laptop.getByRole('link', { name: 'Read', exact: true }).click();
    await expect(laptop.getByText('Votes', { exact: true }).locator('..')).toContainText(
      '1for I am a reader',
    );
    await laptopContext.close();
  });
});
