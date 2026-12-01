import { expect, test } from '@playwright/test';
import { createBuildHabit, signUp } from './helpers.js';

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

  test('Habits Scorecard: design a habit from a behaviour', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/scorecard');
    await page.getByLabel('What do you do?').fill('Scroll in bed');
    await page.getByRole('radio', { name: '− Bad habit' }).check();
    await page.getByRole('button', { name: 'Add to scorecard' }).click();

    await page.getByRole('link', { name: 'Design a habit to break it: Scroll in bed' }).click();
    // The Designer opens on Basics, in break mode, with the name filled in.
    await expect(page.getByLabel('Habit to break')).toHaveValue('Scroll in bed');
  });

  test('Insights: opens from Habits, changes window, and waits for data on a new habit', async ({
    page,
  }) => {
    await signUp(page);
    await createBuildHabit(page, { name: 'Run' });
    await page.goto('/habits');
    await page.getByRole('link', { name: /^Insights/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible();

    // A habit that started today has nothing due yet (today never counts as a miss).
    await expect(page.getByText('Not enough to show yet')).toBeVisible();
    await page.getByRole('radio', { name: '30 days' }).check();
    await expect(page.getByText('Not enough to show yet')).toBeVisible();
    await page.getByRole('link', { name: 'Habits', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
  });

  test('Monthly & annual review: reflect, complete, and it survives a reload', async ({ page }) => {
    await signUp(page);
    await page.goto('/review');
    await page.getByRole('link', { name: /Monthly & annual review/ }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Monthly & annual review' }),
    ).toBeVisible();

    await page.getByRole('radio', { name: 'Annual' }).check();
    await page.getByLabel('Core values').fill('health, craft');
    await page.getByLabel('My one focus for next year').fill('Keep showing up');
    await page.getByRole('button', { name: 'Complete review' }).click();
    await expect(page.getByText(/A finished review can’t be changed/)).toBeVisible();

    await page.reload();
    await page.getByRole('radio', { name: 'Annual' }).check();
    await expect(page.getByLabel('My one focus for next year')).toHaveValue('Keep showing up');
    await expect(page.getByText(/A finished review can’t be changed/)).toBeVisible();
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

  test('Habit contract: write it, sign it, and it survives a reload', async ({ page }) => {
    await signUp(page);
    await createBuildHabit(page, { name: 'Run' });
    await page.getByRole('tab', { name: 'Design' }).click();
    await page.getByRole('link', { name: 'Write a contract' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habit contract' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign the contract' }).click();
    await expect(page.getByText('What do you commit to?')).toBeVisible();

    await page.getByLabel('I commit to').fill('Run three mornings a week');
    await page.getByLabel('If I break it').fill('Donate $20');
    await page.getByLabel('Held to account by (optional)').fill('Sam');
    await page.getByRole('button', { name: 'Sign the contract' }).click();

    const contract = page.getByRole('article', { name: 'The contract' });
    await expect(contract).toContainText('Run three mornings a week');
    await expect(contract).toContainText(/Signed on \d{4}-\d{2}-\d{2}/);

    await page.reload();
    await expect(page.getByRole('article', { name: 'The contract' })).toContainText('Donate $20');

    await page.getByRole('button', { name: 'Tear up the contract' }).click();
    await expect(page.getByRole('link', { name: 'Write a contract' })).toBeVisible();
  });
});
