import { expect, test } from '@playwright/test';
import { signUp } from './helpers.js';

test.describe('Phase 7 extras', () => {
  test('Habits Scorecard: add, rate and remove a behaviour', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits');
    await page.getByRole('link', { name: /Habits Scorecard/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits Scorecard' })).toBeVisible();

    await page.getByLabel('What do you do?').fill('Check my phone in bed');
    await page.getByRole('radio', { name: '− Bad habit' }).check();
    await page.getByRole('button', { name: 'Add to scorecard' }).click();

    const scorecard = page.getByRole('region', { name: 'Your scorecard' });
    await expect(scorecard).toContainText('Check my phone in bed');
    await expect(scorecard.getByRole('status')).toContainText('0 good · 1 bad · 0 neutral');

    // It is saved on the server: it is still there after a reload.
    await page.reload();
    await expect(scorecard).toContainText('Check my phone in bed');

    await page.getByRole('button', { name: 'Neutral (=) for Check my phone in bed' }).click();
    await expect(scorecard.getByRole('status')).toContainText('0 good · 0 bad · 1 neutral');

    await page.getByRole('button', { name: 'Remove Check my phone in bed' }).click();
    await expect(page.getByText('Your scorecard is empty.')).toBeVisible();
  });

  test('Template library: a template fills in the whole design', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/new');
    await page.getByRole('radio', { name: 'Skip for now' }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Browse the template library' }).click();
    await page.getByRole('button', { name: /Drink more water/ }).click();
    await expect(page.getByLabel('Habit name')).toHaveValue('Drink water');

    // Every required step is already filled in, so the habit can be saved straight away.
    for (let step = 0; step < 7; step++) {
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await page.getByRole('button', { name: 'Save habit' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  });
});
