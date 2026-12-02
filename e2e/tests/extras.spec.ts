import { expect, test } from '@playwright/test';
import {
  build,
  createBuildHabit,
  day,
  mainNav,
  seedAccount,
  signUp,
  syncStatus,
  waitForServiceWorker,
  waitUntilSavedOnDevice,
} from './helpers.js';

test.describe('Phase 7 extras', () => {
  test('Habits Scorecard: add, rate and remove a behaviour', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits');
    await page.getByRole('link', { name: /Habits Scorecard/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits Scorecard' })).toBeVisible();

    await page.getByLabel('What do you do?').fill('Check my phone in bed');
    await page.getByRole('radio', { name: '− Bad habit' }).check();
    await page.getByRole('button', { name: 'Add to scorecard' }).click();

    const scorecard = page.getByRole('region', { name: 'Your scorecard' });
    await expect(scorecard).toContainText('Check my phone in bed');
    await expect(scorecard.getByRole('status')).toContainText('0 good · 1 bad · 0 neutral');

    // It is saved on the server: it is still there after a reload.
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await page.reload();
    await expect(scorecard).toContainText('Check my phone in bed');

    await page.getByRole('button', { name: 'Neutral (=) for Check my phone in bed' }).click();
    await expect(scorecard.getByRole('status')).toContainText('0 good · 0 bad · 1 neutral');

    await page.getByRole('button', { name: 'Remove Check my phone in bed' }).click();
    await expect(page.getByText('Your scorecard is empty.')).toBeVisible();
  });

  test('Habits Scorecard: design a habit from a behaviour', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/scorecard');
    await page.getByLabel('What do you do?').fill('Scroll in bed');
    await page.getByRole('radio', { name: '− Bad habit' }).check();
    await page.getByRole('button', { name: 'Add to scorecard' }).click();

    await page.getByRole('link', { name: 'Design a habit to break it: Scroll in bed' }).click();
    // The Designer opens on Basics, in break mode, with the name filled in.
    await expect(page.getByLabel('Habit to break', { exact: true })).toHaveValue('Scroll in bed');
  });

  test('Insights: opens from Habits, changes window, and waits for data on a new habit', async ({
    page,
  }) => {
    await signUp(page);
    await createBuildHabit(page, { name: 'Run' });
    await page.goto('/habits');
    await page.getByRole('link', { name: /^Insights/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible();

    // A habit that started today has nothing due yet (today never counts as a miss).
    await expect(page.getByText('Not enough to show yet')).toBeVisible();
    await page.getByRole('radio', { name: '30 days' }).check();
    await expect(page.getByText('Not enough to show yet')).toBeVisible();
    await page.getByRole('link', { name: 'Habits', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
  });

  test('Insights: time of day compares a morning habit with an evening one', async ({ page }) => {
    const api = await seedAccount(page.request, 'insights-time');
    const morning = await api.habit({
      ...build('Run', '🏃', 'teal', '07:00', 'the park', 'Put on shoes'),
      startDate: day(-10),
    });
    const evening = await api.habit({
      ...build('Read', '📖', 'blue', '21:30', 'bed', 'Read one page'),
      startDate: day(-10),
    });
    // Ten settled days: the morning habit always, the evening one only on the last two.
    await api.entries(morning, [-10, -9, -8, -7, -6, -5, -4, -3, -2, -1]);
    await api.entries(evening, [-10, -9, -8, -7, -6, -5, -4, -3], 'missed');
    await api.entries(evening, [-2, -1]);

    await page.goto('/habits/insights');
    const card = page.getByRole('region', { name: 'Time of day' });
    await expect(card.getByRole('status')).toHaveText(
      'Mornings are your strongest part of the day; evenings are the hardest.',
    );
    await expect(card.getByRole('img', { name: 'Morning: 100% of 10 due' })).toBeVisible();
    await expect(card.getByRole('img', { name: 'Evening: 20% of 10 due' })).toBeVisible();
  });

  test('Monthly & annual review: reflect, complete, and it survives a reload', async ({ page }) => {
    await signUp(page);
    await page.goto('/review');
    await page.getByRole('link', { name: /Monthly & annual review/ }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Monthly & annual review' }),
    ).toBeVisible();

    await page.getByRole('radio', { name: 'Annual' }).check();
    await page.getByLabel('Core values').fill('health, craft');
    await page.getByLabel('My one focus for next year').fill('Keep showing up');
    await page.getByRole('button', { name: 'Complete review' }).click();
    await expect(page.getByText(/A finished review can’t be changed/)).toBeVisible();

    await page.reload();
    await page.getByRole('radio', { name: 'Annual' }).check();
    await expect(page.getByLabel('My one focus for next year')).toHaveValue('Keep showing up');
    await expect(page.getByText(/A finished review can’t be changed/)).toBeVisible();
  });

  test('Template library: a template fills in the whole design', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/new');
    await page.getByRole('radio', { name: 'Skip for now' }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Browse the template library' }).click();
    await page.getByRole('button', { name: /Drink more water/ }).click();
    await expect(page.getByLabel('Habit name')).toHaveValue('Drink water');

    // Every required step is already filled in, so the habit can be saved straight away.
    for (let step = 0; step < 7; step++) {
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await page.getByRole('button', { name: 'Save habit' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  });

  test('Habit contract: write it, sign it, and it survives a reload', async ({ page }) => {
    await signUp(page);
    await createBuildHabit(page, { name: 'Run' });
    await page.getByRole('tab', { name: 'Design' }).click();
    await page.getByRole('link', { name: 'Write a contract' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Habit contract' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign the contract' }).click();
    await expect(page.getByText('What do you commit to?')).toBeVisible();

    await page.getByLabel('I commit to').fill('Run three mornings a week');
    await page.getByLabel('If I break it').fill('Donate $20');
    await page.getByLabel('Held to account by (optional)').fill('Sam');
    await page.getByRole('button', { name: 'Sign the contract' }).click();

    const contract = page.getByRole('article', { name: 'The contract' });
    await expect(contract).toContainText('Run three mornings a week');
    await expect(contract).toContainText(/Signed on \d{4}-\d{2}-\d{2}/);

    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('article', { name: 'The contract' })).toContainText('Donate $20');

    await page.getByRole('button', { name: 'Tear up the contract' }).click();
    await expect(page.getByRole('link', { name: 'Write a contract' })).toBeVisible();
  });

  test('Environment audit: add a space and a cue, tick the change done, and reload', async ({
    page,
  }) => {
    await signUp(page);
    await page.goto('/habits');
    await page.getByRole('link', { name: /Environment audit/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Environment audit' })).toBeVisible();

    await page.getByRole('button', { name: 'Add a space' }).click();
    await page.getByRole('button', { name: 'Bedroom' }).click();
    await page.getByRole('button', { name: 'Add space' }).click();
    const bedroom = page.getByRole('region', { name: 'Bedroom' });
    await expect(bedroom).toBeVisible();

    await page.getByRole('button', { name: 'Add a cue to Bedroom' }).click();
    await page
      .getByLabel('What is there, and what does it prompt?')
      .fill('Charger next to the bed → scrolling');
    await page.getByLabel('One change (optional)').fill('Charge it in the kitchen');
    await page.getByRole('button', { name: 'Add cue' }).click();
    await expect(bedroom).toContainText('Charger next to the bed → scrolling');

    const summary = page.getByRole('region', { name: 'Your environment' }).getByRole('status');
    await expect(summary).toContainText(
      '1 space · 0 helping · 1 hurting · 0 changes done · 1 to do',
    );
    // Ticked at once; the change is sent in the background.
    await page.getByRole('checkbox', { name: 'Done: Charge it in the kitchen' }).check();
    await expect(summary).toContainText('1 change done · 0 to do');

    // It is saved on the server: it is all still there after a reload.
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Bedroom' })).toContainText(
      'Charge it in the kitchen',
    );
    await expect(
      page.getByRole('checkbox', { name: 'Done: Charge it in the kitchen' }),
    ).toBeChecked();
  });

  test('Environment audit: design a habit from a cue that hurts', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/environment');
    await page.getByRole('button', { name: 'Add a space' }).click();
    await page.getByRole('button', { name: 'Desk' }).click();
    await page.getByRole('button', { name: 'Add space' }).click();
    await page.getByRole('button', { name: 'Add a cue to Desk' }).click();
    await page
      .getByLabel('What is there, and what does it prompt?')
      .fill('Phone face up → checking it');
    await page.getByLabel('One change (optional)').fill('Put the phone in a drawer');
    await page.getByRole('button', { name: 'Add cue' }).click();

    await page
      .getByRole('button', { name: 'Actions for cue: Phone face up → checking it' })
      .click();
    await page.getByRole('link', { name: /Design a habit/ }).click();
    // The Designer opens on Basics in break mode, and the Habit Card preview already shows the
    // change as the cue to hide.
    await expect(page.getByRole('radio', { name: 'Break a habit' })).toBeChecked();
    await expect(page.getByRole('region', { name: 'Habit Card preview' })).toContainText(
      'Hide the cue: Put the phone in a drawer.',
    );
  });
  test('offline: the scorecard, an audit and a monthly draft are queued, survive a reload, and sync', async ({
    page,
    context,
  }) => {
    await signUp(page);
    await page.goto('/habits/scorecard');
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await waitForServiceWorker(page);
    // Each screen loads its data once, as on any device that has been used online.
    await mainNav(page).getByRole('link', { name: 'Review' }).click();
    await page.getByRole('link', { name: /Monthly & annual review/ }).click();
    await expect(page.getByRole('region', { name: 'Summary' })).toBeVisible();
    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    await page.getByRole('link', { name: /Environment audit/ }).click();
    await expect(page.getByText('Your audit is empty.')).toBeVisible();
    await waitUntilSavedOnDevice(page, {
      changes: 0,
      queries: ['scorecard', 'environment', 'periodic-reviews'],
    });

    const sent: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (
        request.method() !== 'GET' &&
        /\/(scorecard|environment|periodic-reviews)\//.test(pathname)
      )
        sent.push(`${request.method()} ${pathname.split('/').slice(0, 4).join('/')}`);
    });
    await context.setOffline(true);

    await page.getByRole('button', { name: 'Add a space' }).click();
    await page.getByRole('button', { name: 'Kitchen' }).click();
    await page.getByRole('button', { name: 'Add space' }).click();
    await expect(page.getByRole('region', { name: 'Kitchen' })).toBeVisible();

    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    await page.getByRole('link', { name: /Habits Scorecard/ }).click();
    await page.getByLabel('What do you do?').fill('Make coffee');
    await page.getByRole('radio', { name: '+ Good habit' }).check();
    await page.getByRole('button', { name: 'Add to scorecard' }).click();
    await expect(page.getByRole('region', { name: 'Your scorecard' })).toContainText('Make coffee');

    // Insights are computed on the device: they open offline too.
    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    await page.getByRole('link', { name: /^Insights/ }).click();
    await expect(page.getByText('Not enough to show yet')).toBeVisible();

    await mainNav(page).getByRole('link', { name: 'Review' }).click();
    await page.getByRole('link', { name: /Monthly & annual review/ }).click();
    await expect(page.getByRole('region', { name: 'Summary' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Complete review' })).toBeDisabled();
    await page.getByLabel('What went well?').fill('Wrote my day down');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(syncStatus(page, 'Offline · 3 changes waiting')).toBeVisible();

    // Closing and reopening the app offline keeps every change, on screen and in the queue.
    await waitUntilSavedOnDevice(page, {
      changes: 3,
      queries: ['scorecard', 'environment', 'periodic-reviews'],
    });
    await page.reload();
    await expect(page.getByLabel('What went well?')).toHaveValue('Wrote my day down');
    await expect(syncStatus(page, 'Offline · 3 changes waiting')).toBeVisible();
    expect(sent).toEqual([]);

    await context.setOffline(false);
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    expect(sent).toEqual([
      'PUT /api/v1/environment',
      'PUT /api/v1/scorecard',
      'PUT /api/v1/periodic-reviews',
    ]);
  });
});
