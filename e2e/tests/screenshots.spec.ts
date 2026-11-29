import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createBuildHabit, mainNav, scrollPageTo, signUp } from './helpers.js';

/**
 * Phone screenshots of the key screens, light and dark, for reviewing UI changes
 * (docs/08-mobile-app-experience.md §5). Not compared against anything, because fonts render
 * differently from machine to machine: CI uploads them as the "mobile-screenshots" artifact.
 */
const OUT = join(import.meta.dirname, '..', 'screenshots');

const shoot = (page: Page, name: string) =>
  page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled' });

test('phone screenshots of the key screens', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Phone screenshots only');

  await signUp(page);
  await createBuildHabit(page);
  await mainNav(page).getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Mark Read done' }).click();
  // The check-in toast covers the list: let it go before taking pictures.
  await page.getByRole('button', { name: 'Dismiss' }).click();

  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark Read done' })).toBeVisible();
    await shoot(page, `${theme}-1-today`);

    await page.getByRole('button', { name: 'More options for Read' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shoot(page, `${theme}-2-check-in-sheet`);
    await page.keyboard.press('Escape');

    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
    await shoot(page, `${theme}-3-habits`);

    await page.getByRole('link', { name: 'Read', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Read' })).toBeVisible();
    await shoot(page, `${theme}-4-habit-detail`);

    // A confirmation as an action sheet.
    await page.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByRole('dialog', { name: 'Archive “Read”?' })).toBeVisible();
    await shoot(page, `${theme}-4b-archive-confirmation`);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    await page.goto('/habits/new');
    await expect(page.getByRole('heading', { level: 2, name: 'Identity' })).toBeVisible();
    await shoot(page, `${theme}-5-designer`);

    await page.goto('/settings');
    await expect(page.getByText('API: healthy')).toBeVisible();
    await shoot(page, `${theme}-6-settings`);
    // Scrolled: the large title has moved into the blurred top bar.
    await scrollPageTo(page, 400);
    await expect(page.locator('[data-collapsed]')).toBeVisible();
    await shoot(page, `${theme}-7-settings-scrolled`);
  }
});
