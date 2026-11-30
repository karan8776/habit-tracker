import { expect, test } from '@playwright/test';
import { mainNav, signUp } from './helpers.js';

/**
 * Phase 6: push reminders. A headless browser has no push service, so this checks what a person
 * sees on a server without VAPID keys (the e2e API has none): the screen explains it instead of
 * offering a switch that could never work. The sending side is covered by the API's tests.
 */
test('Settings → Reminders explains when the server has no reminders set up', async ({ page }) => {
  await signUp(page);
  await mainNav(page).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: /Reminders/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(page.getByText(/Reminders aren’t set up on this server/)).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
});
