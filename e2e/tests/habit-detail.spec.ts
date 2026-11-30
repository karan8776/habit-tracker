import { expect, type Page, test } from '@playwright/test';
import { build, day, range, seedAccount, weekStartOf } from './helpers.js';

/**
 * UX-7 "done when" (docs/08-mobile-app-experience.md §6): Habit detail as a hero, ⋯ and four
 * sections. Every action from before is still reachable, a day is edited from the week sheet (its
 * rows at least 44 px tall), and links into the page land on the right section: the restart-small
 * card's "Add an if-then plan" on Plans, the slip-up page on Slip-ups.
 */

/** "November 23", as the app writes a day of the month (the browser's locale is en-US). */
const monthDay = (date: string) => {
  const [year, month, dayOfMonth] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(Date.UTC(year, month - 1, dayOfMonth));
};

/**
 * "Read", every day for two weeks, done until three days ago: yesterday and the day before were
 * missed, so Today shows "Restart small".
 */
async function seedReader(page: Page) {
  const api = await seedAccount(page.request, 'detail');
  const identityId = await api.identity('I am a reader');
  const read = await api.habit({
    ...build('Read', '📖', 'blue', '21:30', 'bed', 'Read one page'),
    identityId,
    startDate: day(-13),
  });
  await api.entries(read, range(-13, -3));
  return { api, read };
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
/** One of Progress's tiles, by its label. */
const stat = (page: Page, label: string) =>
  page
    .locator('dl > div')
    .filter({ has: page.getByRole('term').getByText(label, { exact: true }) });

test('links land on the right section, and a day is edited from its week', async ({ page }) => {
  const { read } = await seedReader(page);
  await page.goto('/');

  // The restart-small card's "Add an if-then plan" opens the habit's Plans.
  await page
    .getByRole('region', { name: 'Restart small: Read' })
    .getByRole('link', { name: 'Add an if-then plan' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/habits/${read}#plans$`));
  await expect(tab(page, 'Plans')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'If-then plans' })).toBeVisible();

  // Progress: the URL has no hash, and the numbers (11 of 13 due days in the last 30).
  await tab(page, 'Progress').click();
  await expect(page).toHaveURL(new RegExp(`/habits/${read}$`));
  await expect(stat(page, 'Consistency, 30 days')).toContainText(/85%11 full · 0 minimum/);

  // Yesterday's week: its days as rows a thumb can hit.
  const weekStart = weekStartOf(-1);
  await page.getByRole('button', { name: `Edit the week of ${monthDay(weekStart)}` }).click();
  const week = page.getByRole('dialog', {
    name: weekStart === weekStartOf(0) ? 'This week' : `Week of ${monthDay(weekStart)}`,
  });
  await expect(week).toBeVisible();
  const yesterday = week.getByRole('button', {
    name: new RegExp(`${monthDay(day(-1))}: missed\\. Edit$`),
  });
  const box = await yesterday.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  // Back-fill it: its editor opens above the week, which shows the change when it closes.
  await yesterday.click();
  await page.getByRole('dialog', { name: 'Read' }).getByRole('button', { name: /^Done/ }).click();
  await expect(page.getByRole('dialog', { name: 'Read' })).toBeHidden();
  await expect(
    week.getByRole('button', { name: new RegExp(`${monthDay(day(-1))}: full version`) }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect(stat(page, 'Consistency, 30 days')).toContainText(/92%12 full · 0 minimum/);

  // Saved: after a reload the heatmap shows it.
  await page.reload();
  await expect(
    page.getByRole('img', { name: new RegExp(`${monthDay(day(-1))}: full version`) }),
  ).toBeVisible();

  // The identity it votes for, from the hero: its habits as cards, and its votes.
  await page.getByRole('link', { name: 'I am a reader' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'I am a reader' })).toBeVisible();
  await expect(page.getByText('12 votes · 1 habit')).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Habits that vote for it' })
      .getByRole('img', { name: /^Last 7 days: / }),
  ).toBeVisible();
});

test('the slip-up page lands on the habit’s Slip-ups, with the slip in the log', async ({
  page,
}) => {
  const { read } = await seedReader(page);
  await page.goto(`/slip/${read}?date=${day(-1)}`);
  await page.getByRole('radio', { name: 'Energy' }).check();
  await page.getByLabel('What happened', { exact: true }).fill('Fell asleep on the sofa');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page).toHaveURL(new RegExp(`/habits/${read}#slip-ups$`));
  await expect(tab(page, 'Slip-ups')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('list', { name: 'Slip-ups for Read' })).toContainText(
    'Fell asleep on the sofa',
  );
});

test.describe('on a phone, with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });
  test.skip(({ isMobile }) => !isMobile, 'Touch and first-view motion on a phone');

  test('the days come in once, and a tapped week opens', async ({ page }) => {
    const { read } = await seedReader(page);
    await page.goto(`/habits/${read}`);
    const cells = page.getByRole('list', { name: 'Read, last 12 weeks' }).getByRole('img');
    await expect(cells.first()).toBeVisible();
    // First view: each day comes in (staggered), and ends fully shown.
    const animation = () => cells.last().evaluate((cell) => getComputedStyle(cell).animationName);
    expect(await animation()).toBe('cell-in');
    await expect
      .poll(() => cells.last().evaluate((cell) => getComputedStyle(cell).opacity))
      .toBe('1');

    // Back from another section: they're simply there.
    await tab(page, 'Design').tap();
    await tab(page, 'Progress').tap();
    await expect(cells.first()).toBeVisible();
    expect(await animation()).toBe('none');

    await page
      .getByRole('button', { name: /^Edit the week of/ })
      .last()
      .tap();
    await expect(page.getByRole('dialog', { name: 'This week' })).toBeVisible();
  });
});
