import { expect, test } from '@playwright/test';
import {
  logIn,
  newLaptop,
  persistedQueryData,
  returnToTab,
  signUp,
  syncStatus,
  waitForServiceWorker,
} from './helpers.js';

/** The behaviours the device has saved for the Scorecard (none if it has no copy yet). */
const savedScorecard = async (page: Parameters<typeof persistedQueryData>[0]) =>
  ((await persistedQueryData(page, ['scorecard'])) as { behavior: string }[] | undefined)?.map(
    (item) => item.behavior,
  );

test.describe('Full offline-first sync (Phase 8)', () => {
  test('one pull fills every screen: a change from another device opens offline, and a removal syncs', async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    const email = await signUp(page);
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await waitForServiceWorker(page);

    // The laptop adds a behaviour to the Scorecard, a screen the phone has never opened.
    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email, '/habits/scorecard');
    await expect(laptop.getByRole('heading', { level: 1, name: 'Habits Scorecard' })).toBeVisible();
    await laptop.getByLabel('What do you do?').fill('Read on the train');
    await laptop.getByRole('radio', { name: '+ Good habit' }).check();
    await laptop.getByRole('button', { name: 'Add to scorecard' }).click();
    await expect(syncStatus(laptop, 'Synced')).toBeVisible();

    // The phone's next pull (here: returning to the tab) brings it, and the device keeps it.
    await expect
      .poll(async () => {
        await returnToTab(page);
        return savedScorecard(page);
      })
      .toEqual(['Read on the train']);

    // Offline, the app reopens with it, on a screen never opened on this device.
    await context.setOffline(true);
    await page.reload();
    await page.goto('/habits/scorecard');
    await expect(page.getByRole('region', { name: 'Your scorecard' })).toContainText(
      'Read on the train',
    );

    // Back online, a removal on the laptop reaches the phone as a deletion.
    await context.setOffline(false);
    await laptop.reload();
    await laptop.getByRole('button', { name: 'Remove Read on the train' }).click();
    await expect(laptop.getByText('Your scorecard is empty.')).toBeVisible();
    await expect(syncStatus(laptop, 'Synced')).toBeVisible();
    await expect
      .poll(async () => {
        await returnToTab(page);
        return page.getByText('Your scorecard is empty.').isVisible();
      })
      .toBe(true);

    await laptopContext.close();
  });
});
