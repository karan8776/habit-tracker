import { expect, type Page, test } from '@playwright/test';
import { centreOf, designBuildHabit, settledTop, signUp, touchDrag } from './helpers.js';

/**
 * Focused flows (docs/08-mobile-app-experience.md §4.6, UX-8), in a real browser: the Designer's
 * steps slide the way you go, its Habit Card preview peeks above the buttons and opens with a drag,
 * Next and the buttons stay above the keyboard, pickers are grid sheets, and saving a new habit
 * plays a success animation, then Today highlights it. Every gesture also has a button (the
 * preview's handle, Back · Next), which the other specs use.
 */

const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click();
const step = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name })).toBeVisible();

async function openDesigner(page: Page) {
  await signUp(page);
  await page.goto('/habits/new');
  await step(page, 'Identity');
}

type MovesWindow = Window & { __moves: number[] };

/** Records, every frame for a moment, how far sideways the step on screen is (px, right > 0). */
async function recordStepMoves(page: Page) {
  await page.evaluate(() => {
    const moves: number[] = [];
    (window as unknown as MovesWindow).__moves = moves;
    const start = performance.now();
    const frame = () => {
      const shown = document.querySelector('form > div > section:not([aria-hidden])');
      if (shown) moves.push(new DOMMatrixReadOnly(getComputedStyle(shown).transform).m41);
      if (performance.now() - start < 900) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function stepMoves(page: Page): Promise<number[]> {
  await page.waitForTimeout(1000);
  return page.evaluate(() => (window as unknown as MovesWindow).__moves);
}

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'The preview peek and the gestures are the phone layout');

  test.describe('with motion on', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('Next slides the next step in from the right, Back from the left', async ({ page }) => {
      await openDesigner(page);
      await page.getByLabel('Identity statement').fill('I am a reader');

      await recordStepMoves(page);
      await next(page);
      await step(page, 'Basics');
      let moves = await stepMoves(page);
      expect(Math.max(...moves)).toBeGreaterThan(40);
      expect(moves.at(-1)).toBe(0);
      // The step that left is gone at once for screen readers.
      await expect(page.getByRole('heading', { level: 2, name: 'Identity' })).toHaveCount(0);

      await recordStepMoves(page);
      await page.getByRole('button', { name: 'Back' }).click();
      await step(page, 'Identity');
      moves = await stepMoves(page);
      expect(Math.min(...moves)).toBeLessThan(-40);
      expect(moves.at(-1)).toBe(0);
      // The page never got wider than the phone.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        await page.evaluate(() => window.innerWidth),
      );
    });

    test('the preview peeks above the buttons: drag it up to open it, down to close it', async ({
      page,
    }) => {
      await openDesigner(page);
      await page.getByLabel('Identity statement').fill('I am a runner');
      const handle = page.getByRole('button', { name: 'Preview' });
      const preview = page.getByRole('region', { name: 'Habit Card preview' });
      const next = page.getByRole('button', { name: 'Next' });
      // Only the handle shows, right above the buttons. (It slides back in once the field is
      // left: measure it where it stops.)
      await page.getByRole('heading', { level: 2, name: 'Identity' }).click();
      await expect(handle).toBeInViewport();
      await expect(preview).not.toBeInViewport();
      const closedAt = await settledTop(handle);
      expect(closedAt + 40).toBeLessThan((await next.boundingBox())!.y);

      // A short drag up: not far enough, so it goes back.
      let start = await centreOf(handle);
      await touchDrag(page, start, { x: start.x, y: start.y - 30 }, 8, 30);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(async () => Math.round((await handle.boundingBox())!.y)).toBe(closedAt);

      // Dragged up far: it opens, and shows the design so far.
      await touchDrag(page, start, { x: start.x, y: start.y - 320 }, 20, 25);
      await expect(handle).toHaveAttribute('aria-expanded', 'true');
      await expect(preview).toBeInViewport();
      await expect(preview.getByText('I am a runner')).toBeVisible();
      // Where the spring has taken it: the finger must land on the handle, not on the preview.
      expect(await settledTop(handle)).toBeLessThan(closedAt - 100);

      // Dragged down: it closes.
      start = await centreOf(handle);
      await touchDrag(page, start, { x: start.x, y: start.y + 300 }, 20, 25);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(async () => Math.round((await handle.boundingBox())!.y)).toBe(closedAt);

      // A tap opens it too; a tap above it closes it.
      await handle.tap();
      await expect(handle).toHaveAttribute('aria-expanded', 'true');
      await page.touchscreen.tap(20, 120);
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
    });

    test('saving plays the success animation, then Today highlights the new habit', async ({
      page,
    }) => {
      await signUp(page);
      await designBuildHabit(page);
      await page.getByRole('button', { name: 'Save habit' }).click();

      const overlay = page.locator('.backdrop-blur-sm').getByText('Habit saved', { exact: true });
      await expect(overlay).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
      await expect(overlay).toHaveCount(0);
      await expect(page.getByText('Habit saved. It syncs to your other devices.')).toBeVisible();
      const ring = page.locator('[class*="animate-highlight"]');
      await expect(ring).toHaveCount(1);
      // Round the new habit's card, then gone.
      const card = page.getByRole('list', { name: 'Today’s habits' }).getByRole('listitem');
      await expect(card.locator('[class*="animate-highlight"]')).toHaveCount(1);
      await expect(ring).toHaveCount(0, { timeout: 5000 });
      // Back doesn't reopen the finished flow.
      await page.goBack();
      await expect(page).not.toHaveURL(/\/habits\/new/);
    });
  });

  test('Next stays above the keyboard, and the preview gets out of the way while typing', async ({
    page,
  }) => {
    await openDesigner(page);
    const peek = page.locator('[data-peek]');
    const nextButton = page.getByRole('button', { name: 'Next' });
    await expect(peek).toHaveCSS('opacity', '1');

    await page.getByLabel('Identity statement').focus();
    await expect(peek).toHaveCSS('opacity', '0');
    await expect(peek).toHaveCSS('visibility', 'hidden');
    // What useKeyboardInset sets while the on-screen keyboard covers 300 px of the screen.
    await page.evaluate(() =>
      document.documentElement.style.setProperty('--keyboard-inset', '300px'),
    );
    const height = await page.evaluate(() => window.innerHeight);
    await expect
      .poll(async () => Math.round((await nextButton.boundingBox())!.y))
      .toBeLessThan(height - 300 - 44);
    await expect(nextButton).toBeInViewport();

    await page.evaluate(() =>
      document.documentElement.style.setProperty('--keyboard-inset', '0px'),
    );
    await page.getByRole('heading', { level: 2, name: 'Identity' }).click();
    await expect(peek).toHaveCSS('opacity', '1');
  });

  test('the icon and colour are chosen from grid sheets', async ({ page }) => {
    await openDesigner(page);
    await page.getByRole('radio', { name: 'Skip for now' }).check();
    await next(page);
    await step(page, 'Basics');
    await page.getByLabel('Habit name').fill('Meditate');

    const icon = page.getByRole('button', { name: /^Icon/ });
    await icon.tap();
    const icons = page.getByRole('dialog', { name: 'Icon' });
    await expect(icons).toBeVisible();
    await expect(icons.getByRole('radio', { name: 'No icon' })).toBeFocused();
    await icons.getByRole('radio', { name: 'Icon 🧘' }).tap();
    await expect(icons).toHaveCount(0);
    await expect(icon).toContainText('🧘');
    await expect(page.getByRole('button', { name: 'Preview' })).toBeVisible();
    await expect(page.locator('[data-peek]')).toContainText('🧘 Meditate');

    const colour = page.getByRole('button', { name: /^Colour/ });
    await colour.tap();
    const colours = page.getByRole('dialog', { name: 'Colour' });
    await colours.getByRole('radio', { name: 'Violet' }).tap();
    await expect(colours).toHaveCount(0);
    await expect(colour).toContainText('Violet');
  });

  test('× asks before leaving a draft, and keeps it', async ({ page }) => {
    await openDesigner(page);
    await page.getByLabel('Identity statement').fill('I am a writer');
    await page.getByRole('link', { name: 'Close' }).click();
    const ask = page.getByRole('dialog', { name: 'Leave the Designer?' });
    await ask.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();

    await page.goto('/habits/new');
    await expect(page.getByText('We restored your unsaved draft.')).toBeVisible();
    await expect(page.getByLabel('Identity statement')).toHaveValue('I am a writer');
  });
});

test('on a laptop the preview sits under the form', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones get the peek');
  await openDesigner(page);
  await expect(page.locator('[data-peek]')).toHaveCount(0);
  await page.getByLabel('Identity statement').fill('I am a reader');
  await expect(
    page.getByRole('region', { name: 'Habit Card preview' }).getByText('I am a reader'),
  ).toBeVisible();
});
