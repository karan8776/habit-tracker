import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
} from '@playwright/test';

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
  // A new account is taken straight to designing its first habit (onboarding). Most tests want
  // the app itself: leave the Designer (nothing to discard) and open Today.
  await expect(page.getByText('Let’s set up your first habit.')).toBeVisible();
  await page.getByRole('link', { name: 'Close' }).click();
  await mainNav(page).getByRole('link', { name: 'Today' }).click();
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

/**
 * Opens the Settings tab, and from its list the sub-page named `section` (Account, Preferences…).
 * Without a section it stays on the list.
 */
export async function openSettings(
  page: Page,
  section?: 'Account' | 'Devices' | 'Preferences' | 'Data' | 'About',
): Promise<void> {
  await mainNav(page).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  if (!section) return;
  await page.getByRole('list', { name: 'Settings' }).getByRole('link', { name: section }).click();
  await expect(page.getByRole('heading', { level: 1, name: section })).toBeVisible();
  if (section === 'Preferences')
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

/**
 * Designs a daily build habit (see designBuildHabit) and saves it: Today opens with it (and a
 * "Habit saved" toast), then its page from the toast. Ends on the habit's page.
 */
export async function createBuildHabit(page: Page, options: DesignOptions = {}): Promise<void> {
  await designBuildHabit(page, options);
  await page.getByRole('button', { name: 'Save habit' }).click();
  await expect(page.getByText(/Habit saved/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: options.name ?? 'Read', exact: true }),
  ).toBeVisible();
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
 * The data the device has persisted for one query (the first query with this key), or undefined.
 * For waiting until a change is in the saved cache, not only on screen: the cache is written a
 * moment after a change, so a reload straight away would restore the old value.
 */
export function persistedQueryData(page: Page, queryKey: string[]): Promise<unknown> {
  return page.evaluate(
    (wanted) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('habit-tracker');
        open.onerror = () => reject(open.error ?? new Error('IndexedDB unavailable'));
        open.onsuccess = () => {
          const request = open.result
            .transaction('keyval', 'readonly')
            .objectStore('keyval')
            .get('query-cache');
          request.onsuccess = () => {
            const saved = request.result
              ? (JSON.parse(request.result as string) as {
                  clientState: { queries: { queryKey: string[]; state: { data?: unknown } }[] };
                })
              : undefined;
            resolve(
              saved?.clientState.queries.find(
                (query) => JSON.stringify(query.queryKey) === JSON.stringify(wanted),
              )?.state.data,
            );
          };
        };
      }),
    queryKey,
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

/* ---------- Accounts filled through the API (faster than the Designer) ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
/** The device's calendar day, `offset` days from today (the browser uses the same time zone). */
export function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** The Monday starting the calendar week that contains day(offset) (the app's default week start). */
export function weekStartOf(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The calendar dates (`YYYY-MM-DD`) of the 7-day week starting `weekStart`. */
export function datesOfWeek(weekStart: string): string[] {
  const [year, month, dayOfMonth] = weekStart.split('-').map(Number) as [number, number, number];
  return range(0, 6).map((i) => {
    const date = new Date(year, month - 1, dayOfMonth + i);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  });
}

/** Signs up through the API (the refresh cookie lands in the page's browser context). */
export async function seedAccount(request: APIRequestContext, label = 'today') {
  const email = uniqueEmail(label);
  const register = await request.post('/api/v1/auth/register', {
    data: {
      email,
      password: PASSWORD,
      name: 'Demo',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  expect(register.ok(), await register.text()).toBe(true);
  const { accessToken } = (await register.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };

  return {
    email,
    async identity(statement: string): Promise<string> {
      const id = randomUUID();
      const response = await request.put(`/api/v1/identities/${id}`, {
        headers,
        data: { statement },
      });
      expect(response.ok(), await response.text()).toBe(true);
      return id;
    },
    async habit(fields: Record<string, unknown>): Promise<string> {
      const id = randomUUID();
      const response = await request.put(`/api/v1/habits/${id}`, {
        headers,
        data: {
          startDate: day(-6),
          measure: { type: 'check' },
          schedule: { type: 'daily' },
          ...fields,
        },
      });
      expect(response.ok(), await response.text()).toBe(true);
      return id;
    },
    async entries(habitId: string, days: number[], status = 'done', value?: number) {
      for (const offset of days) {
        const response = await request.put(`/api/v1/habits/${habitId}/entries/${day(offset)}`, {
          headers,
          data: { status, value },
        });
        expect(response.ok(), await response.text()).toBe(true);
      }
    },
    /** Like `entries`, but for an exact calendar date rather than an offset from today. */
    async entryOn(habitId: string, date: string, status = 'done', value?: number) {
      const response = await request.put(`/api/v1/habits/${habitId}/entries/${date}`, {
        headers,
        data: { status, value },
      });
      expect(response.ok(), await response.text()).toBe(true);
    },
    /** Logs a slip-up for an exact calendar date (also marks that day's check-in missed). */
    async slipUp(habitId: string, date: string, fields: Record<string, unknown> = {}) {
      const id = randomUUID();
      const response = await request.put(`/api/v1/slip-ups/${id}`, {
        headers,
        data: {
          habitId,
          date,
          category: 'time',
          whatHappened: 'Ran out of time',
          obstaclePlanId: null,
          planOutcome: 'no-plan',
          lawToStrengthen: null,
          recoveryAction: 'Try again tomorrow',
          newPlan: null,
          ...fields,
        },
      });
      expect(response.ok(), await response.text()).toBe(true);
      return id;
    },
  };
}

/** A build habit with an implementation intention and a 2-minute version. */
export const build = (
  name: string,
  icon: string,
  color: string,
  time: string,
  location: string,
  twoMinuteVersion: string,
) => ({
  kind: 'build',
  name,
  icon,
  color,
  design: {
    obvious: { implementationIntention: { behavior: name.toLowerCase(), time, location } },
    easy: { twoMinuteVersion },
  },
});

/* ---------- Touch input (Playwright's touchscreen can only tap) ---------- */

export interface Point {
  x: number;
  y: number;
}

/**
 * A finger moving from `from` to `to` in `steps` moves, `stepMs` apart, then lifting: a slow drag
 * with many steps, a flick with a few quick ones. `hold`: it stays still first (a long press,
 * then a drag), for that many ms, or until the promise it returns settles: wait for what the
 * long press does (e.g. a card lifted), so a slow machine whose timer fires late doesn't move the
 * finger too soon. (Playwright's touchscreen can only tap.)
 */
export async function touchDrag(
  page: Page,
  from: Point,
  to: Point,
  steps: number,
  stepMs: number,
  hold: number | (() => Promise<unknown>) = 0,
) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove', { x, y }: Point) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y }] });
  await touch('touchStart', from);
  if (typeof hold === 'function') await hold();
  else if (hold > 0) await page.waitForTimeout(hold);
  for (let step = 1; step <= steps; step++) {
    await page.waitForTimeout(stepMs);
    await touch('touchMove', {
      x: from.x + ((to.x - from.x) * step) / steps,
      y: from.y + ((to.y - from.y) * step) / steps,
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/**
 * An element's top (rounded, in px) once it has stopped moving: the same in two readings 100 ms
 * apart. For something a spring or a transition is still carrying when the test looks at it.
 */
export async function settledTop(locator: Locator): Promise<number> {
  let last: number | undefined;
  await expect
    .poll(
      async () => {
        const top = Math.round((await locator.boundingBox())!.y);
        const settled = top === last;
        last = top;
        return settled;
      },
      { intervals: [100] },
    )
    .toBe(true);
  return last!;
}

export async function centreOf(locator: Locator): Promise<Point> {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Waits until the service worker controls the page, so the app can open offline. A page that
 * loaded before the worker activated isn't controlled until it reloads, so reload once if needed
 * (the app's data is already on the server or in the outbox, so nothing is lost).
 */
export async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (await page.evaluate(() => navigator.serviceWorker.controller === null)) {
    await page.reload();
  }
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}
