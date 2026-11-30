import { expect, test } from '@playwright/test';
import { mainNav, signUp } from './helpers.js';

test.describe('Smoke test', () => {
  test('a visitor sees Log in, and deep links come back after logging in', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
    await expect(page).toHaveTitle('Log in · Habit Tracker');

    await page.goto('/review');
    await expect(page).toHaveURL(/\/login\?next=%2Freview$/);
  });

  test('the app shell loads, navigates and reaches the API and database', async ({ page }) => {
    await signUp(page);
    await expect(page).toHaveTitle('Today · Habit Tracker');
    await expect(mainNav(page)).toHaveCount(1);

    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    await expect(page).toHaveURL(/\/habits$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();

    await mainNav(page).getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('list', { name: 'About' }).getByRole('link', { name: 'About' }).click();
    await expect(page.getByText('API: healthy')).toBeVisible();
  });

  test('the API is reachable on the web origin through /api', async ({ request }) => {
    const ready = await request.get('/api/v1/ready');
    expect(ready.status()).toBe(200);
    expect(await ready.json()).toMatchObject({
      status: 'ok',
      details: { database: { status: 'up' } },
    });
  });

  test('the app is installable (web app manifest)', async ({ request }) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBe(true);
    expect(await manifest.json()).toMatchObject({
      name: 'Habit Tracker',
      display: 'standalone',
      icons: expect.arrayContaining([expect.objectContaining({ sizes: '512x512' })]),
    });
  });
});
