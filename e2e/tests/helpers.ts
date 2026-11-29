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

/**
 * Scrolls the page to `y`, again until it gets there: a screen still loading its data can be too
 * short at first, and the browser stops at the bottom.
 */
export async function scrollPageTo(page: Page, y: number): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate((top) => {
        window.scrollTo(0, top);
        return Math.round(window.scrollY);
      }, y),
    )
    .toBe(y);
}

export async function openSettings(page: Page): Promise<void> {
  await mainNav(page).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Monday' })).toBeVisible();
}

const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click();
const step = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name })).toBeVisible();

interface DesignOptions {
  identity?: string;
  name?: string;
  /** Runs on the "Slip-up plans" step (step 7), e.g. to add if-then plans. */
  atPlans?: (page: Page) => Promise<void>;
}

/** Identity → Basics → the Four Laws → Schedule → Habit Card, with the minimum a build habit needs. */
export async function designBuildHabit(
  page: Page,
  { identity = 'I am a reader', name = 'Read', atPlans }: DesignOptions = {},
) {
  await page.goto('/habits/new');
  await step(page, 'Identity');
  await page.getByLabel('Identity statement').fill(identity);
  await next(page);
  await step(page, 'Basics');
  await page.getByLabel('Habit name').fill(name);
  await next(page);
  await step(page, 'Obvious');
  await page.getByLabel('I will…').fill('read 10 pages');
  await page.getByLabel('At', { exact: true }).fill('21:30');
  await page.getByLabel('In', { exact: true }).fill('bed');
  await next(page);
  await step(page, 'Attractive');
  await next(page);
  await step(page, 'Easy');
  await page.getByLabel('2-minute version').fill('Read one page');
  await next(page);
  await step(page, 'Satisfying');
  await next(page);
  await step(page, 'Schedule');
  await next(page);
  await step(page, 'Slip-up plans');
  await atPlans?.(page);
  await next(page);
  await step(page, 'Habit Card');
}

/** Designs a daily build habit (see designBuildHabit) and saves it. Ends on the habit's page. */
export async function createBuildHabit(page: Page, options: DesignOptions = {}): Promise<void> {
  await designBuildHabit(page, options);
  await page.getByRole('button', { name: 'Save habit' }).click();
  await expect(page.getByText(/Habit saved/)).toBeVisible();
}

interface DeviceState {
  /** Changes waiting in the outbox. */
  changes: number;
  /** The first segment of every query key in the saved cache, e.g. "habits". */
  queries: string[];
}

/** What the app has saved in IndexedDB: the outbox and the persisted query cache. */
function readDeviceState(page: Page): Promise<DeviceState> {
  return page.evaluate(
    () =>
      new Promise<DeviceState>((resolve, reject) => {
        const open = indexedDB.open('habit-tracker');
        open.onerror = () => reject(open.error ?? new Error('IndexedDB unavailable'));
        open.onsuccess = () => {
          const store = open.result.transaction('keyval', 'readonly').objectStore('keyval');
          const outbox = store.get('outbox');
          const cache = store.get('query-cache');
          store.transaction.oncomplete = () => {
            const saved = cache.result
              ? (JSON.parse(cache.result as string) as {
                  clientState: { queries: { queryKey: string[] }[] };
                })
              : undefined;
            resolve({
              changes: (outbox.result as unknown[] | undefined)?.length ?? 0,
              queries: saved?.clientState.queries.map((query) => query.queryKey[0]!) ?? [],
            });
          };
        };
      }),
  );
}

/**
 * Waits until the device has saved `changes` queued changes and a cache holding `queries`, so a
 * reload is like closing the app afterwards (both are written a moment after a change).
 */
export async function waitUntilSavedOnDevice(
  page: Page,
  { changes, queries }: { changes: number; queries: string[] },
): Promise<void> {
  await expect
    .poll(async () => {
      const state = await readDeviceState(page);
      return state.changes === changes && queries.every((key) => state.queries.includes(key));
    })
    .toBe(true);
}
