import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { build, type Point, range, seedAccount, touchDrag } from './helpers.js';

/**
 * Check-in delight & gestures (docs/08-mobile-app-experience.md, UX-5), on a phone with real
 * touch input: swipe a card right to complete it, left for its actions, hold it for the menu,
 * pull Today down to sync, the one-time hint, and the burst and confetti (none with reduced
 * motion). Every gesture also has a button (the check, ⋯), which the other specs use.
 */
const OUT = join(import.meta.dirname, '..', 'screenshots');

const READ = build('Read', '📖', 'blue', '21:30', 'bed', 'Read one page');

/** The device has seen the swipe hint: no card peeks while a test touches it. */
const hintSeen = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('habit-tracker:swipe-hint', 'seen'));

async function openToday(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
}

/**
 * A point on a habit's card, `at` of the way across it, level with its name. Up to about 0.6 it's
 * the card itself; further right are its ⋯ and check buttons, where a swipe never starts.
 */
async function grip(page: Page, name: string, at: number): Promise<Point> {
  const link = page.getByRole('link', { name, exact: true });
  const [card, label] = await Promise.all([
    link.locator('xpath=ancestor::li').boundingBox(),
    link.boundingBox(),
  ]);
  return { x: card!.x + card!.width * at, y: label!.y + label!.height / 2 };
}

/** Where the card is: the x of its name, which moves with it. */
const cardX = async (page: Page, name: string) =>
  Math.round((await page.getByRole('link', { name, exact: true }).boundingBox())!.x);

/** A finger held still on `at` until `until` holds, then lifted. */
async function hold(page: Page, at: Point, until: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await until();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.skip(({ isMobile }) => !isMobile, 'Touch gestures are for phones');

test.describe('with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('swipe a card right to complete it, and again to undo it', async ({ page }) => {
    await hintSeen(page);
    const api = await seedAccount(page.request);
    await api.habit(READ);
    await openToday(page);
    const check = page.getByRole('button', { name: 'Mark Read done' });
    const toasts = page.getByRole('region', { name: 'Notifications' });
    const width = page.viewportSize()!.width;
    const resting = await cardX(page, 'Read');
    const from = await grip(page, 'Read', 0.2);

    // A short swipe springs back.
    await touchDrag(page, from, { x: from.x + 60, y: from.y }, 10, 30);
    await expect.poll(() => cardX(page, 'Read')).toBe(resting);
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    // From the side of the screen (where the system back swipe starts): nothing moves.
    const edge = { x: 10, y: from.y };
    await touchDrag(page, edge, { x: edge.x + width * 0.7, y: edge.y }, 15, 30);
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    // Far enough: done, with the usual toast, and the card is back in its place.
    await touchDrag(page, from, { x: from.x + width * 0.6, y: from.y }, 20, 30);
    await expect(check).toHaveAttribute('aria-pressed', 'true');
    await expect(toasts).toContainText('+1 vote');
    await expect.poll(() => cardX(page, 'Read')).toBe(resting);
    // A swipe isn't a tap: the habit's page didn't open.
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

    // Swiped right again, it's undone. (The day was complete: "All 1 done" came in above it.)
    await expect(page.getByText(/All 1 done\./)).toBeVisible();
    const again = await grip(page, 'Read', 0.2);
    await touchDrag(page, again, { x: again.x + width * 0.6, y: again.y }, 20, 30);
    await expect(check).toHaveAttribute('aria-pressed', 'false');
    await expect(toasts).toContainText('Check-in removed.');
  });

  test('swipe a card left for the 2-minute version, Skip and More; a tap closes them', async ({
    page,
  }) => {
    await hintSeen(page);
    const api = await seedAccount(page.request);
    await api.habit(READ);
    await openToday(page);
    const resting = await cardX(page, 'Read');
    const action = (name: string) => page.getByRole('button', { name, exact: true });
    const swipeLeft = async () => {
      // After an action the card slides back shut (about 300 ms): start from where it rests.
      await expect.poll(() => cardX(page, 'Read')).toBe(resting);
      const from = await grip(page, 'Read', 0.55);
      await touchDrag(page, from, { x: from.x - 180, y: from.y }, 15, 30);
      await expect(action('Skip Read')).toBeVisible();
    };

    // Open, they stay open; a tap on the card (here its ⋯, now at the left) closes them, and does
    // nothing else.
    await swipeLeft();
    await expect(action('2-minute version of Read')).toBeVisible();
    await expect(action('More for Read')).toBeVisible();
    const { y } = await grip(page, 'Read', 0.2);
    await page.touchscreen.tap(60, y);
    await expect(action('Skip Read')).toHaveCount(0);
    await expect.poll(() => cardX(page, 'Read')).toBe(resting);
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

    await swipeLeft();
    await action('2-minute version of Read').click();
    await expect(page.getByText('2-minute version logged')).toBeVisible();
    await expect(action('Skip Read')).toHaveCount(0);

    await swipeLeft();
    await action('Skip Read').click();
    const skip = page.getByRole('dialog', { name: 'Read' });
    await expect(skip.getByText('Why are you skipping?')).toBeVisible();
    await skip.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    await swipeLeft();
    await action('More for Read').click();
    const menu = page.getByRole('dialog', { name: 'Read' });
    await expect(menu.getByRole('button', { name: /Did the 2-minute version/ })).toBeVisible();
    await menu.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  });

  test('hold a card for its actions (the ⋯ menu), without opening the habit', async ({ page }) => {
    await hintSeen(page);
    const api = await seedAccount(page.request);
    await api.habit(READ);
    await openToday(page);
    const menu = page.getByRole('dialog', { name: 'Read' });
    await hold(page, await grip(page, 'Read', 0.3), () => expect(menu).toBeVisible());
    await expect(menu.getByRole('button', { name: /Did the 2-minute version/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  });

  test('pull Today down to sync: a check-in from another device shows', async ({ page }) => {
    await hintSeen(page);
    const api = await seedAccount(page.request);
    const read = await api.habit(READ);
    await openToday(page);
    const check = page.getByRole('button', { name: 'Mark Read done' });
    await expect(check).toHaveAttribute('aria-pressed', 'false');
    // Done elsewhere (straight through the API, like another device).
    await api.entries(read, [0]);

    const indicator = page.locator('[data-pull-to-refresh]');
    // Not far enough: it goes back without refreshing.
    await touchDrag(page, { x: 200, y: 200 }, { x: 200, y: 250 }, 10, 25);
    await page.waitForTimeout(700);
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    // Far enough: the page doesn't move, the indicator spins, then says it's synced.
    await touchDrag(page, { x: 200, y: 200 }, { x: 200, y: 420 }, 20, 25);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(indicator).toContainText('Synced');
    await expect(check).toHaveAttribute('aria-pressed', 'true');
    await expect(indicator).not.toContainText('Synced');
  });

  test('the first card peeks once, to show that cards can be swiped', async ({ page }) => {
    const api = await seedAccount(page.request);
    await api.habit(READ);
    await openToday(page);
    const resting = await cardX(page, 'Read');
    // A little to the right (what a swipe right does), then back.
    await expect
      .poll(async () => (await cardX(page, 'Read')) - resting, { timeout: 5000, intervals: [40] })
      .toBeGreaterThan(20);
    await expect.poll(() => cardX(page, 'Read')).toBe(resting);
    expect(await page.evaluate(() => localStorage.getItem('habit-tracker:swipe-hint'))).toBe(
      'seen',
    );

    // Remembered: not again.
    await page.reload();
    await expect(page.getByRole('link', { name: 'Read', exact: true })).toBeVisible();
    const seen: number[] = [];
    for (let sample = 0; sample < 25; sample++) {
      seen.push(await cardX(page, 'Read'));
      await page.waitForTimeout(100);
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBe(0);
  });

  test('a check-in bursts, and the day’s last one throws confetti; both then leave', async ({
    page,
  }) => {
    await hintSeen(page);
    const api = await seedAccount(page.request);
    await api.habit(READ);
    await openToday(page);
    await page.getByRole('button', { name: 'Mark Read done' }).click();
    await expect(page.locator('[data-burst]')).toHaveCount(1);
    await expect(page.locator('[data-confetti]')).toHaveCount(1);
    await expect(page.getByText(/All 1 done\./)).toBeVisible();
    await expect(page.locator('[data-burst], [data-confetti]')).toHaveCount(0);
    // They never widen the page.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      page.viewportSize()!.width,
    );
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no burst, no confetti and no peek; the state still changes', async ({ page }) => {
    const api = await seedAccount(page.request);
    await api.habit(READ);
    await openToday(page);
    const check = page.getByRole('button', { name: 'Mark Read done' });
    await check.click();
    await expect(check).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/All 1 done\./)).toBeVisible();
    await expect(page.locator('[data-burst], [data-confetti]')).toHaveCount(0);
    // The hint waits for a device with motion on.
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => localStorage.getItem('habit-tracker:swipe-hint'))).toBeNull();
  });

  test('phone screenshots: a swipe each way, the number sheet and a milestone', async ({
    page,
  }) => {
    await hintSeen(page);
    const api = await seedAccount(page.request);
    await api.habit(build('Morning run', '🏃', 'teal', '07:00', 'the park', 'Put on shoes'));
    // Six votes so far: the next one is a milestone.
    const meditate = await api.habit(
      build('Meditate', '🧘', 'violet', '07:30', 'living room', 'One deep breath'),
    );
    await api.entries(meditate, range(-6, -1));
    await api.habit({ ...READ, measure: { type: 'count', target: 10, unit: 'pages' } });
    const shoot = (name: string) =>
      page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled' });

    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await openToday(page);

      // Mid-swipe right, far enough: the card's colour fills in behind it. Then back, not done.
      const from = await grip(page, 'Morning run', 0.2);
      const cdp = await page.context().newCDPSession(page);
      const move = (type: 'touchStart' | 'touchMove', x: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y: from.y }] });
      await move('touchStart', from.x);
      for (let step = 1; step <= 12; step++) await move('touchMove', from.x + step * 20);
      await page.waitForTimeout(300);
      await shoot(`${theme}-1e-today-swipe-done`);
      for (let step = 11; step >= 0; step--) await move('touchMove', from.x + step * 20);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
      await expect(page.getByRole('button', { name: 'Mark Morning run done' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );

      // Swiped left: its actions.
      const right = await grip(page, 'Morning run', 0.55);
      await touchDrag(page, right, { x: right.x - 180, y: right.y }, 15, 30);
      await expect(page.getByRole('button', { name: 'Skip Morning run' })).toBeVisible();
      await shoot(`${theme}-1f-today-swipe-actions`);
      await page.touchscreen.tap(60, right.y);
      await expect(page.getByRole('button', { name: 'Skip Morning run' })).toHaveCount(0);

      // The quick number sheet.
      await page.getByRole('button', { name: 'Log Read' }).click();
      const pad = page.getByRole('dialog', { name: 'Read' });
      for (let step = 0; step < 4; step++) {
        await pad.getByRole('button', { name: 'One more' }).click();
      }
      await expect(pad.getByLabel('How many pages?')).toHaveValue('4');
      await shoot(`${theme}-2b-number-sheet`);
      await pad.getByRole('button', { name: 'Close' }).click();

      // The 7th vote: a milestone.
      const check = page.getByRole('button', { name: 'Mark Meditate done' });
      await check.click();
      const milestone = page.getByRole('dialog', { name: '7 votes' });
      await expect(milestone).toBeVisible();
      await shoot(`${theme}-2c-milestone`);
      await milestone.getByRole('button', { name: 'Keep going' }).click();
      // Undone, so the other theme gets the milestone too.
      await check.click();
      await expect(check).toHaveAttribute('aria-pressed', 'false');
    }
  });
});
