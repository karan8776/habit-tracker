import { expect, type Locator, type Page, test } from '@playwright/test';
import { createBuildHabit, mainNav, signUp } from './helpers.js';

/**
 * Sheets, action sheets and toasts (docs/08-mobile-app-experience.md, UX-3), with motion on and
 * real touch input: drag a sheet down to close it, swipe a toast away. Every gesture also has a
 * button (×, Cancel, Dismiss), which the other specs use.
 */

interface Point {
  x: number;
  y: number;
}

/**
 * A finger moving from `from` to `to` in `steps` moves, `stepMs` apart, then lifting: a slow drag
 * with many steps, a flick with a few quick ones. (Playwright's touchscreen can only tap.)
 */
async function touchDrag(page: Page, from: Point, to: Point, steps: number, stepMs: number) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove', { x, y }: Point) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y }] });
  await touch('touchStart', from);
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

async function centreOf(locator: Locator): Promise<Point> {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Today with one habit, "Read", checked in or not. */
async function today(page: Page) {
  await signUp(page);
  await createBuildHabit(page);
  await mainNav(page).getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
}

const openMenu = async (page: Page) => {
  await page.getByRole('button', { name: 'More options for Read' }).click();
  const sheet = page.getByRole('dialog', { name: 'Read' });
  await expect(sheet).toBeVisible();
  // Settled: it has sprung all the way up.
  const bottom = await page.evaluate(() => window.innerHeight);
  await expect
    .poll(() => sheet.evaluate((node) => Math.round(node.getBoundingClientRect().bottom)))
    .toBe(bottom);
  return sheet;
};

test.describe('on a phone, with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });
  test.skip(({ isMobile }) => !isMobile, 'Touch gestures are for phones');

  test('a sheet dragged a little springs back; dragged far or flicked, it closes', async ({
    page,
  }) => {
    await today(page);
    const allSheets = page.locator('[role="dialog"]');

    // A short, slow drag of the header: not far enough, so it springs back.
    let sheet = await openMenu(page);
    const restingTop = (await sheet.boundingBox())!.y;
    const header = sheet.getByRole('heading', { name: 'Read' });
    let start = await centreOf(header);
    await touchDrag(page, start, { x: start.x, y: start.y + 40 }, 10, 30);
    await expect
      .poll(async () => Math.round((await sheet.boundingBox())!.y))
      .toBe(Math.round(restingTop));
    await expect(sheet).toBeVisible();

    // Slowly, past a quarter of its height: it closes.
    const height = (await sheet.boundingBox())!.height;
    await touchDrag(page, start, { x: start.x, y: start.y + height * 0.6 }, 25, 30);
    await expect(allSheets).toHaveCount(0);
    // Focus is back on ⋯.
    await expect(page.getByRole('button', { name: 'More options for Read' })).toBeFocused();

    // A quick flick down, however short: it closes.
    sheet = await openMenu(page);
    start = await centreOf(sheet.getByRole('heading', { name: 'Read' }));
    await touchDrag(page, start, { x: start.x, y: start.y + 60 }, 3, 10);
    await expect(allSheets).toHaveCount(0);

    // Dragging the list of actions scrolls it, it doesn't move the sheet.
    sheet = await openMenu(page);
    start = await centreOf(sheet.getByRole('button', { name: 'Skip' }));
    await touchDrag(page, start, { x: start.x, y: start.y + 150 }, 15, 30);
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(allSheets).toHaveCount(0);
  });

  test('a toast swiped sideways goes; a short swipe, or one from the screen’s edge, doesn’t', async ({
    page,
  }) => {
    await today(page);
    await page.getByRole('button', { name: 'Mark Read done' }).click();
    const toast = page
      .getByRole('region', { name: 'Notifications' })
      .getByRole('status')
      .filter({ hasText: 'vote for I am a reader' });
    await expect(toast).toBeVisible();
    // Settled: it has sprung all the way in (no transform left).
    await expect
      .poll(() => toast.evaluate((node) => getComputedStyle(node).transform))
      .toBe('none');
    const box = (await toast.boundingBox())!;
    const start = { x: box.x + 60, y: box.y + box.height / 2 };

    // A short swipe springs back.
    await touchDrag(page, start, { x: start.x + 50, y: start.y }, 10, 30);
    await expect
      .poll(async () => Math.round((await toast.boundingBox())!.x))
      .toBe(Math.round(box.x));

    // From the edge of the screen (where the system back swipe starts): nothing moves.
    const edge = { x: 18, y: start.y };
    await touchDrag(page, edge, { x: edge.x + 250, y: edge.y }, 10, 30);
    await expect(toast).toBeVisible();
    expect(Math.round((await toast.boundingBox())!.x)).toBe(Math.round(box.x));

    // Far enough: it slides away.
    await touchDrag(page, start, { x: start.x + 220, y: start.y }, 20, 30);
    await expect(toast).toHaveCount(0);
  });
});

test.describe('on a laptop', () => {
  test.skip(({ isMobile }) => isMobile, 'The centred dialog is for larger screens');

  test('a sheet is a centred dialog without a drag handle', async ({ page }) => {
    await today(page);
    await page.getByRole('button', { name: 'More options for Read' }).click();
    const sheet = page.getByRole('dialog', { name: 'Read' });
    await expect(sheet).toBeVisible();
    const { x, y } = await centreOf(sheet);
    const viewport = page.viewportSize()!;
    expect(Math.abs(x - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(y - viewport.height / 2)).toBeLessThan(2);

    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More options for Read' })).toBeFocused();
  });
});
