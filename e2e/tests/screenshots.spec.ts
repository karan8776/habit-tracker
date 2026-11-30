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
  const habitPage = new URL(page.url()).pathname;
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
    await expect(page.getByRole('list', { name: 'Read, last 12 weeks' })).toBeVisible();
    await shoot(page, `${theme}-4-habit-detail`);

    // This week of the heatmap, its days full size.
    await page
      .getByRole('button', { name: /^Edit the week of/ })
      .last()
      .click();
    await expect(page.getByRole('dialog', { name: 'This week' })).toBeVisible();
    await shoot(page, `${theme}-4c-week-sheet`);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    // ⋯: its actions. Archive asks first, in an action sheet.
    await page.getByRole('button', { name: 'More options for Read' }).click();
    const actions = page.getByRole('dialog', { name: 'Read' });
    await expect(actions).toBeVisible();
    await shoot(page, `${theme}-4d-habit-actions`);
    await actions.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByRole('dialog', { name: 'Archive “Read”?' })).toBeVisible();
    await shoot(page, `${theme}-4b-archive-confirmation`);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    // The Design section: its Habit Card.
    await page.getByRole('tab', { name: 'Design' }).click();
    await expect(page.getByRole('link', { name: 'Edit design' })).toBeVisible();
    await shoot(page, `${theme}-4e-habit-design`);

    // The identity it votes for, from the hero.
    await page.getByRole('link', { name: 'I am a reader' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'I am a reader' })).toBeVisible();
    await shoot(page, `${theme}-4f-identity`);

    await page.goto('/habits/new');
    await expect(page.getByRole('heading', { level: 2, name: 'Identity' })).toBeVisible();
    await shoot(page, `${theme}-5-designer`);
    // The Habit Card preview, opened from its peek above the buttons.
    const preview = page.getByRole('button', { name: 'Preview' });
    await preview.click();
    await expect(preview).toHaveAttribute('aria-expanded', 'true');
    await shoot(page, `${theme}-5b-designer-preview`);
    await page.keyboard.press('Escape');
    await expect(preview).toHaveAttribute('aria-expanded', 'false');
    // Basics: choice chips, and the icon and colour rows that open grid sheets.
    await page.getByRole('radio', { name: 'Skip for now' }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Basics' })).toBeVisible();
    await shoot(page, `${theme}-5c-designer-basics`);
    await page.getByRole('button', { name: /^Icon/ }).click();
    await expect(page.getByRole('dialog', { name: 'Icon' })).toBeVisible();
    await shoot(page, `${theme}-5d-icon-sheet`);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    // × with a draft asks first. Discarding it leaves the next pass a fresh Designer.
    await page.getByRole('link', { name: 'Close' }).click();
    await expect(page.getByRole('dialog', { name: 'Leave the Designer?' })).toBeVisible();
    await shoot(page, `${theme}-5e-designer-leave`);
    await page.getByRole('button', { name: 'Discard draft' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();

    // The slip-up flow's first step, on its own page.
    await page.goto(habitPage.replace('/habits/', '/slip/'));
    await expect(page.getByRole('heading', { level: 2, name: 'What happened?' })).toBeVisible();
    await shoot(page, `${theme}-5f-slip-up-flow`);

    await page.goto('/settings');
    await expect(page.getByText('API: healthy')).toBeVisible();
    await shoot(page, `${theme}-6-settings`);
    // Scrolled: the large title has moved into the blurred top bar.
    await scrollPageTo(page, 400);
    await expect(page.locator('[data-collapsed]')).toBeVisible();
    await shoot(page, `${theme}-7-settings-scrolled`);
  }
});
