import { randomUUID } from 'node:crypto';
import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test';

export const PASSWORD = 'correct horse battery staple';

/** A unique account per test, so tests can run in parallel against one database. */
export const uniqueEmail = (label = 'e2e') => `${label}-${randomUUID()}@example.test`;

/** The navigation for this screen size: bottom tab bar on phones, sidebar on larger screens. */
export const mainNav = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });

export const syncStatus = (page: Page, label: string | RegExp) =>
  page.getByRole('status', {
    name: typeof label === 'string' ? `Sync status: ${label}` : label,
  });

export async function signUp(page: Page, email = uniqueEmail()): Promise<string> {
  await page.goto('/signup');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  return email;
}

export async function logIn(page: Page, email: string, path = '/login'): Promise<void> {
  await page.goto(path);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** A second device: its own browser context (cookies, storage), with a laptop's user agent. */
export function newLaptop(browser: Browser, baseURL: string | undefined): Promise<BrowserContext> {
  return browser.newContext({
    ...(baseURL && { baseURL }),
    viewport: { width: 1280, height: 800 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  });
}

/**
 * What the browser does when the user returns to the tab: TanStack Query refetches on it.
 * (A hidden-then-visible switch can't be triggered for real in a headless browser.)
 */
export async function returnToTab(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
  );
}

export async function openSettings(page: Page): Promise<void> {
  await mainNav(page).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Monday' })).toBeVisible();
}
