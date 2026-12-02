import { expect, type Page, test } from '@playwright/test';
import {
  createBuildHabit,
  mainNav,
  openSettings,
  persistedQueryData,
  scrollPageTo,
  signUp,
} from './helpers.js';

/**
 * The app shell (docs/08-mobile-app-experience.md, UX-2): page transitions, the tab bar, focused
 * flows and the status bar colour, in a real browser with view transitions.
 */

interface Transition {
  /** The direction the app set on <html data-nav>. */
  nav: string | undefined;
  /** The view-transition-names that animated. */
  names: string[];
}

type RecordingWindow = Window & { __transitions: Transition[] };

/** Records each view transition as it starts: its direction and what moved. */
async function recordTransitions(page: Page) {
  await page.addInitScript(() => {
    const recording = window as unknown as RecordingWindow;
    recording.__transitions = [];
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      const transition = start(update);
      void transition.ready.then(() => {
        const names = document
          .getAnimations()
          .map((animation) => (animation.effect as KeyframeEffect | null)?.pseudoElement ?? '')
          .map((pseudo) => /\((.+)\)/.exec(pseudo)?.[1] ?? '');
        recording.__transitions.push({
          nav: document.documentElement.dataset['nav'],
          names: [...new Set(names)].filter(Boolean),
        });
      });
      return transition;
    }) as typeof document.startViewTransition;
  });
}

/** The transitions since the last call (waits for the next one). */
async function nextTransition(page: Page): Promise<Transition> {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as RecordingWindow).__transitions.length))
    .toBeGreaterThan(0);
  const [transition] = await page.evaluate(() =>
    (window as unknown as RecordingWindow).__transitions.splice(0),
  );
  return transition!;
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

test.describe('Page transitions', () => {
  test('screens move the way you go, and back and forward work as before', async ({ page }) => {
    await recordTransitions(page);
    await signUp(page);
    await createBuildHabit(page);
    await page.evaluate(() => (window as unknown as RecordingWindow).__transitions.splice(0));

    await mainNav(page).getByRole('link', { name: 'Today' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    expect((await nextTransition(page)).nav).toBe('tab');

    await page.getByRole('link', { name: 'Read', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Read' })).toBeVisible();
    expect((await nextTransition(page)).nav).toBe('push');

    await page.goBack();
    await expect(page).toHaveURL('/');
    expect((await nextTransition(page)).nav).toBe('pop');

    await page.goForward();
    await expect(page.getByRole('heading', { level: 1, name: 'Read' })).toBeVisible();
    expect((await nextTransition(page)).nav).toBe('push');

    await page.getByRole('link', { name: 'Back to Habits' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
    expect((await nextTransition(page)).nav).toBe('pop');

    // "+" → New habit (a link in an action sheet).
    await page.getByRole('button', { name: 'New habit or identity' }).click();
    await page
      .getByRole('dialog', { name: 'Create' })
      .getByRole('link', { name: 'New habit' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'New habit' })).toBeVisible();
    expect((await nextTransition(page)).nav).toBe('push');

    await page.getByRole('link', { name: 'Close' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
    expect((await nextTransition(page)).nav).toBe('pop');
  });

  test.describe('with motion on', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('a habit’s card grows into its page’s hero (name and emoji too), and back', async ({
      page,
      isMobile,
    }) => {
      await recordTransitions(page);
      await signUp(page);
      await createBuildHabit(page);
      await mainNav(page).getByRole('link', { name: 'Today' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
      await nextTransition(page);

      await page.getByRole('link', { name: 'Read', exact: true }).click();
      const opening = await nextTransition(page);
      expect(opening.nav).toBe('push');
      // The card grows into the habit page's hero; its emoji and name move into the hero's.
      expect(opening.names).toEqual(
        expect.arrayContaining([
          'root',
          expect.stringMatching(/^habit-card-/),
          expect.stringMatching(/^habit-icon-/),
          expect.stringMatching(/^habit-[0-9a-f]{8}-/),
        ]),
      );
      // The tab bar (or sidebar) is captured on its own, so it stays put while the screen moves.
      expect(opening.names).toContain(isMobile ? 'tab-bar' : 'sidebar');

      await page.goBack();
      const closing = await nextTransition(page);
      expect(closing.nav).toBe('pop');
      expect(closing.names).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^habit-card-/),
          expect.stringMatching(/^habit-[0-9a-f]{8}-/),
        ]),
      );
    });
  });
});

test.describe('Phone shell', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The tab bar and full-screen flows are the phone layout');
  });

  test('a focused flow hides the tab bar and keeps Next on screen', async ({ page }) => {
    await signUp(page);
    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    // Nothing yet: the empty state's own link.
    await page.getByRole('link', { name: 'New habit' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'New habit' })).toBeVisible();

    await expect(mainNav(page)).toHaveCount(0);
    const next = page.getByRole('button', { name: 'Next' });
    await expect(next).toBeInViewport();
    // Still there at the bottom of a long step, without scrolling to the end of the form.
    await page.getByLabel('Identity statement').fill('I am a reader');
    await next.click();
    await expect(page.getByRole('heading', { level: 2, name: 'Basics' })).toBeVisible();
    await expect(next).toBeInViewport();

    // There's a draft now: × asks first (and keeps it).
    await page.getByRole('link', { name: 'Close' }).click();
    await page
      .getByRole('dialog', { name: 'Leave the Designer?' })
      .getByRole('button', { name: 'Leave', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
    await expect(mainNav(page)).toBeVisible();
  });

  test('each tab keeps its scroll position, and tapping the active tab scrolls to the top', async ({
    page,
  }) => {
    // Settings is a short list now: a short window makes it scroll.
    await page.setViewportSize({ width: 390, height: 340 });
    await signUp(page);
    await openSettings(page);
    await scrollPageTo(page, 150);

    await mainNav(page).getByRole('link', { name: 'Today' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect.poll(() => scrollY(page)).toBe(0);

    await mainNav(page).getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect.poll(() => scrollY(page)).toBe(150);

    await mainNav(page).getByRole('link', { name: 'Settings' }).click();
    await expect.poll(() => scrollY(page)).toBe(0);
  });

  test('the title moves into the top bar on scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 340 });
    await signUp(page);
    await openSettings(page);
    const status = page.getByRole('status', { name: 'Sync status: Synced' });
    const bar = status.locator('xpath=ancestor::div[contains(@class, "sticky")]');
    const smallTitle = bar.locator('p[aria-hidden="true"]');
    await expect(smallTitle).toHaveText('Settings');
    await expect(smallTitle).toHaveCSS('opacity', '0');

    await scrollPageTo(page, 150);
    await expect(bar).toHaveAttribute('data-collapsed');
    await expect(smallTitle).toHaveCSS('opacity', '1');
    await expect(bar).toBeInViewport();
    await expect(status).toBeInViewport();
  });
});

test('the status bar colour follows the app’s theme, from the first paint', async ({ page }) => {
  const colours = () =>
    page
      .locator('meta[name="theme-color"]')
      .evaluateAll((tags) => tags.map((tag) => (tag as HTMLMetaElement).content));
  await signUp(page);
  await openSettings(page, 'Preferences');
  expect(await colours()).toEqual(['#f6f8f7', '#0b1513']);

  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect.poll(colours).toEqual(['#0b1513', '#0b1513']);
  // The choice is saved a moment after the screen changes. Reloading before then restores the old
  // cached setting, which the app applies over what the inline script set.
  await expect
    .poll(
      async () =>
        ((await persistedQueryData(page, ['me', 'settings'])) as { theme?: string })?.theme,
    )
    .toBe('dark');
  // Set by the inline script in index.html, before the app starts.
  await page.reload();
  expect(await colours()).toEqual(['#0b1513', '#0b1513']);

  await page.getByRole('radio', { name: 'System' }).check();
  await expect.poll(colours).toEqual(['#f6f8f7', '#0b1513']);
});
