import { expect, test, type Page } from '@playwright/test';
import {
  build,
  datesOfWeek,
  day,
  logIn,
  newLaptop,
  seedAccount,
  waitUntilSavedOnDevice,
  weekStartOf,
} from './helpers.js';

/**
 * Phase 5 "done when" (docs/05-roadmap.md): a week of entries and a slip-up, reviewed from one
 * device and finished on another — the draft (reflection, decisions) carries over, and
 * completing it applies the decision to the habit (docs/modules/04-weekly-review.md §4).
 */

const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click();
const step = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
/**
 * The step's own landmark (`StepPanel` renders a `<section>` named by its heading). The step
 * that's sliding away shares the screen for a moment (StepFlow's cross-fade): scoping to the
 * current step's region, rather than the whole page, keeps queries from matching its leftovers.
 */
const panel = (page: Page, name: string) => page.getByRole('region', { name });

test('a week of entries and a slip-up: start the review on one device, finish it on another', async ({
  page,
  browser,
  baseURL,
}) => {
  const api = await seedAccount(page.request, 'review');
  const habitId = await api.habit({
    ...build('Read', '📖', 'blue', '21:30', 'bed', 'Read one page'),
    measure: { type: 'count', target: 10, unit: 'pages' },
    schedule: { type: 'daily' },
    startDate: day(-60),
  });

  // A full week, safely in the past regardless of what day it is today (exactly two Mondays
  // before the current week): two days done, one a slip-up (which marks it missed).
  const weekStart = weekStartOf(-14);
  const [monday, tuesday, wednesday] = datesOfWeek(weekStart);
  await api.entryOn(habitId, monday!, 'done', 10);
  await api.entryOn(habitId, tuesday!, 'done', 10);
  await api.slipUp(habitId, wednesday!);

  // Start the review from the Review tab's catch-up list (context A).
  await page.goto('/review');
  await expect(page.getByRole('heading', { level: 1, name: 'Weekly review' })).toBeVisible();
  await page.locator(`a[href="/review/${weekStart}"]`).first().click();
  await page.getByRole('link', { name: 'Start review' }).click();
  await expect(page).toHaveURL(`/review/${weekStart}/edit`);

  await step(page, 'Scoreboard');
  await expect(panel(page, 'Scoreboard').getByText('Read')).toBeVisible();
  await next(page);

  await step(page, 'Wins');
  await page
    .getByLabel('What went well? Which habit felt easiest?')
    .fill('Logging after lunch worked well.');
  await next(page);

  await step(page, 'Slips & patterns');
  await expect(
    panel(page, 'Slips & patterns').getByRole('heading', { level: 3, name: 'Patterns' }),
  ).toBeVisible();
  await page.getByLabel('What got in the way?').fill('Ran out of time one evening.');
  await next(page);

  await step(page, 'Habit by habit');
  await expect(panel(page, 'Habit by habit').getByText('Read', { exact: true })).toBeVisible();
  await panel(page, 'Habit by habit').getByRole('radio', { name: 'Level up' }).click();
  // How it felt (WR-11): optional, saved with the decision.
  await panel(page, 'Habit by habit').getByRole('radio', { name: 'A chore' }).click();
  await next(page);

  await step(page, 'Identity check');
  await page
    .getByLabel(
      'Did my actions vote for who I want to become? What would that person do next week?',
    )
    .fill('Mostly — reading before bed is becoming automatic.');
  await next(page);

  await step(page, 'Lessons & focus');
  await page.getByLabel('My one focus for next week').fill('Read a bit earlier in the evening.');
  await page.getByRole('radio', { name: '4' }).click();
  await next(page);

  await step(page, 'Summary & apply');
  const summaryA = panel(page, 'Summary & apply');
  await expect(summaryA.getByText('Level up')).toBeVisible();
  await expect(summaryA.getByText('Read a bit earlier in the evening.')).toBeVisible();

  // The draft is saved (through the outbox) before switching devices.
  await waitUntilSavedOnDevice(page, { changes: 0, queries: ['reviews'] });

  // Finish it from a second device: the same draft, picked up where it was left.
  const laptopContext = await newLaptop(browser, baseURL);
  const laptop = await laptopContext.newPage();
  await logIn(laptop, api.email);
  await expect(laptop.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await laptop.goto(`/review/${weekStart}/edit`);

  await step(laptop, 'Scoreboard');
  await next(laptop);
  await step(laptop, 'Wins');
  await expect(laptop.getByLabel('What went well? Which habit felt easiest?')).toHaveValue(
    'Logging after lunch worked well.',
  );
  await next(laptop);
  await step(laptop, 'Slips & patterns');
  await next(laptop);
  await step(laptop, 'Habit by habit');
  await expect(
    panel(laptop, 'Habit by habit').getByRole('radio', { name: 'Level up' }),
  ).toBeChecked();
  await expect(
    panel(laptop, 'Habit by habit').getByRole('radio', { name: 'A chore' }),
  ).toBeChecked();
  await next(laptop);
  await step(laptop, 'Identity check');
  await next(laptop);
  await step(laptop, 'Lessons & focus');
  await expect(laptop.getByLabel('My one focus for next week')).toHaveValue(
    'Read a bit earlier in the evening.',
  );
  await next(laptop);

  await step(laptop, 'Summary & apply');
  await laptop.getByRole('button', { name: 'Complete review' }).click();
  await expect(laptop).toHaveURL(`/review/${weekStart}`);
  await expect(laptop.getByText(/Completed/)).toBeVisible();
  await expect(laptop.getByText('Level up')).toBeVisible();
  await expect(laptop.getByText('It felt: A chore')).toBeVisible();

  // The decision was actually applied: the habit's level went up.
  await laptop.goto(`/habits/${habitId}`);
  await expect(laptop.getByText(/Level 2/)).toBeVisible();

  // And the first device sees the finished review too.
  await page.goto('/review');
  await page.locator(`a[href="/review/${weekStart}"]`).first().click();
  await expect(page.getByText(/Completed/)).toBeVisible();

  await laptopContext.close();
});
