import { expect, test } from '@playwright/test';
import { mainNav, PASSWORD, uniqueEmail } from './helpers.js';

test.describe('Onboarding (Flow A)', () => {
  test('welcome cards → sign up → first habit → Today', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/welcome$/);
    for (const card of ['Identity', 'Four Laws', 'Never miss twice']) {
      await expect(page.getByRole('heading', { level: 2, name: card })).toBeVisible();
      await page
        .getByRole('button', { name: card === 'Never miss twice' ? 'Create account' : 'Next' })
        .click();
    }

    await expect(page).toHaveURL(/\/signup$/);
    await page.getByLabel('Email').fill(uniqueEmail('onboarding'));
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    // The first identity and habit are designed in the Designer, with a welcome on its first step.
    await expect(page).toHaveURL(/\/habits\/new/);
    await expect(page.getByText('Let’s set up your first habit.')).toBeVisible();
    await page.getByLabel('Identity statement').fill('I am a reader');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Habit name').fill('Read');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('I will…').fill('read 10 pages');
    await page.getByLabel('At', { exact: true }).fill('21:30');
    await page.getByLabel('In', { exact: true }).fill('bed');
    await page.getByRole('button', { name: 'Next' }).click(); // Obvious
    await page.getByRole('button', { name: 'Next' }).click(); // Attractive
    await page.getByLabel('2-minute version').fill('Read one page');
    await page.getByRole('button', { name: 'Next' }).click(); // Easy
    await page.getByRole('button', { name: 'Next' }).click(); // Satisfying
    await page.getByRole('button', { name: 'Next' }).click(); // Schedule
    await page.getByRole('button', { name: 'Next' }).click(); // Slip-up plans
    await page.getByRole('button', { name: 'Save habit' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Today’s habits' })).toContainText('Read');
    await expect(mainNav(page)).toHaveCount(1);
  });

  test('onboarding is offered once: leaving it lands on Today’s empty state', async ({ page }) => {
    await page.goto('/signup');
    await page.getByLabel('Email').fill(uniqueEmail('onboarding-skip'));
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Let’s set up your first habit.')).toBeVisible();
    await page.getByRole('link', { name: 'Close' }).click();
    await mainNav(page).getByRole('link', { name: 'Today' }).click();
    await expect(page.getByText('No active habits yet.')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});
