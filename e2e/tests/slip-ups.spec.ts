import { expect, type Page, test } from '@playwright/test';
import {
  createBuildHabit,
  mainNav,
  returnToTab,
  signUp,
  syncStatus,
  waitUntilSavedOnDevice,
} from './helpers.js';

/**
 * Phase 4 "done when" (docs/05-roadmap.md): the Module 3 acceptance criteria
 * (docs/modules/03-slip-up-planner.md §6) in a real browser, against the real API and database.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const PLAN = 'If I’m exhausted after work, then I will do only the 2-minute version.';
const NEW_PLAN = 'If fell asleep on the sofa, then I will do the 2-minute version: read one page.';

const banner = (page: Page) => page.getByRole('region', { name: 'Never miss twice: Read' });
/** A section of the habit's page (Progress · Design · Plans · Slip-ups). */
const section = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const sheet = (page: Page) => page.getByRole('dialog', { name: 'What got in the way?' });

/** Step 7 of the Designer: one if-then plan from the starter example for "Energy". */
async function addEnergyPlan(page: Page): Promise<void> {
  await page.getByRole('radio', { name: 'Energy' }).check();
  await page.getByRole('button', { name: 'Use this example' }).click();
  await page.getByRole('button', { name: 'Add plan' }).click();
  await expect(page.getByRole('list', { name: 'Your if-then plans' })).toContainText(PLAN);
}

async function openToday(page: Page): Promise<void> {
  await mainNav(page).getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
}

/** Steps 1–3 of the slip-up sheet: energy, a plan that was used, the weakest law "Easy". */
async function describeSlip(page: Page): Promise<void> {
  const flow = sheet(page);
  await flow.getByRole('radio', { name: 'Energy' }).check();
  await flow.getByLabel('What happened', { exact: true }).fill('Fell asleep on the sofa');
  await flow.getByRole('button', { name: 'Next' }).click();
  await flow.getByRole('radio', { name: PLAN }).check();
  await flow.getByRole('radio', { name: 'I used it, but it didn’t help this time' }).check();
  await flow.getByRole('button', { name: 'Next' }).click();
  await flow.getByRole('radio', { name: 'Easy: Was it too big, or too much hassle?' }).check();
  await flow.getByRole('button', { name: 'Next' }).click();
}

test.describe('Slip-up Planner', () => {
  test('plan ahead in the Designer, miss a day, log the slip, and see the next step', async ({
    page,
  }) => {
    const now = Date.now();
    await page.clock.install({ time: now - 2 * DAY_MS });
    await signUp(page);
    await createBuildHabit(page, { atPlans: addEnergyPlan });
    // The plan was saved with the habit: the Habit Card (the page opens on it) lists it, and so
    // do the habit's Plans.
    await expect(
      page.getByText('If I’m exhausted after work → do only the 2-minute version.'),
    ).toBeVisible();
    await section(page, 'Plans');
    await expect(page.getByRole('list', { name: 'If-then plans for Read' })).toContainText(PLAN);

    await openToday(page);
    await page.getByRole('button', { name: 'Mark Read done' }).click();
    await expect(syncStatus(page, 'Synced')).toBeVisible();

    // A day goes by without a check-in.
    await page.clock.setSystemTime(now);
    await returnToTab(page);
    await expect(banner(page)).toContainText('You missed “Read” yesterday.');
    await banner(page).getByRole('button', { name: 'What got in the way of Read?' }).click();

    await describeSlip(page);
    const flow = sheet(page);
    // Slipped yesterday, due again today: the next step is pre-filled for today.
    await expect(flow.getByLabel('Recovery action')).toHaveValue(
      'Today: read one page at 21:30 in bed',
    );
    await flow.getByRole('checkbox', { name: 'Save as a new if-then plan' }).check();
    await flow.getByRole('button', { name: 'Save' }).click();
    await expect(flow.getByText('Logged. Every slip makes the system stronger.')).toBeVisible();
    await expect(
      flow.getByRole('link', { name: 'Strengthen “Easy” in the Designer' }),
    ).toBeVisible();
    await flow.getByRole('button', { name: 'Done' }).click();

    // The banner shows the saved next step instead of the generic one, also after a reload.
    await expect(banner(page)).toContainText(
      'Your next step: Today: read one page at 21:30 in bed',
    );
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await page.reload();
    await expect(banner(page)).toContainText(
      'Your next step: Today: read one page at 21:30 in bed',
    );

    // The habit's page: the new plan and the plan's use (Plans), the slip in the log (Slip-ups).
    await page.getByRole('link', { name: 'Read', exact: true }).click();
    await section(page, 'Plans');
    const plans = page.getByRole('list', { name: 'If-then plans for Read' });
    await expect(plans).toContainText(NEW_PLAN);
    await expect(plans.getByRole('listitem').filter({ hasText: PLAN })).toContainText(
      'Used once · helped 0',
    );
    await section(page, 'Slip-ups');
    const log = page.getByRole('list', { name: 'Slip-ups for Read' });
    await expect(log).toContainText('Fell asleep on the sofa');
    await expect(log).toContainText(`Plan used, but it didn’t help this time: ${PLAN}`);

    // The law diagnostic links to the right Designer step.
    await log.getByRole('link', { name: 'Strengthen it' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Easy' })).toBeVisible();
  });

  test('offline: “I slipped” and the slip-up are queued, and sync once back online', async ({
    page,
    context,
  }) => {
    await signUp(page);
    await createBuildHabit(page, { atPlans: addEnergyPlan });
    await openToday(page);
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && /\/(entries|slip-ups)\//.test(request.url())) {
        sent.push(request.url());
      }
    });

    await context.setOffline(true);
    await page.getByRole('button', { name: 'More options for Read' }).click();
    await page.getByRole('button', { name: /I slipped/ }).click();
    await describeSlip(page);
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    await expect(syncStatus(page, 'Offline · 2 changes waiting')).toBeVisible();
    // The slip shows at once: the day is missed, and its next step is on the banner.
    await expect(page.getByText('Missed', { exact: true })).toBeVisible();
    await expect(banner(page)).toContainText(
      'Your next step: Tomorrow: read one page at 21:30 in bed',
    );

    // Closing and reopening the app offline keeps it, on screen and in the queue.
    await waitUntilSavedOnDevice(page, { changes: 2, queries: ['entries', 'slip-ups'] });
    await page.reload();
    await expect(banner(page)).toContainText('Your next step:');
    expect(sent).toEqual([]);

    await context.setOffline(false);
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    // In order, once each: the day marked missed, then the slip.
    expect(sent.map((url) => (url.includes('/slip-ups/') ? 'slip' : 'entry'))).toEqual([
      'entry',
      'slip',
    ]);
    await page.getByRole('link', { name: 'Read', exact: true }).click();
    await section(page, 'Slip-ups');
    await expect(
      page.getByRole('list', { name: 'Slip-ups for Read' }).getByRole('listitem'),
    ).toHaveCount(1);
  });
});
