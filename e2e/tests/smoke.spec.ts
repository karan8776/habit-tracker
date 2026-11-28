import { expect, test } from '@playwright/test';

test.describe('Phase 0 smoke test', () => {
  test('the app shell loads, navigates and reaches the API and database', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page).toHaveTitle('Today · Habit Tracker');

    // Phones see the bottom tab bar, larger screens the sidebar: use whichever is visible.
    const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
    await expect(nav).toHaveCount(1);

    await nav.getByRole('link', { name: 'Habits' }).click();
    await expect(page).toHaveURL(/\/habits$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();

    await nav.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('status')).toHaveText('API: healthy');
  });

  test('deep links open the right page', async ({ page }) => {
    await page.goto('/review');
    await expect(page.getByRole('heading', { level: 1, name: 'Weekly review' })).toBeVisible();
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
