import { expect, type Page, test } from '@playwright/test';
import { logIn, mainNav, newLaptop, returnToTab, signUp, syncStatus } from './helpers.js';

/**
 * Phase 2 "done when" (docs/05-roadmap.md): the Module 1 acceptance criteria
 * (docs/modules/01-habit-designer.md §7) in a real browser, against the real API and database.
 */

const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click();
const step = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name })).toBeVisible();

/** Identity → Basics → the Four Laws → Schedule → Habit Card, with the minimum a build habit needs. */
async function designBuildHabit(page: Page, { identity = 'I am a reader', name = 'Read' } = {}) {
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
  await next(page);
  await step(page, 'Habit Card');
}

test.describe('Habit Designer', () => {
  test('create an identity and a build habit end to end; it shows on Today', async ({ page }) => {
    await signUp(page);
    const started = Date.now();
    await designBuildHabit(page);

    const card = page.getByRole('region', { name: 'Your Habit Card' });
    await expect(card.getByText('I will read 10 pages at 21:30 in bed.')).toBeVisible();
    await expect(card.getByText('2-minute version: Read one page.')).toBeVisible();
    await expect(card.getByText('I am a reader')).toBeVisible();
    await page.getByRole('button', { name: 'Save habit' }).click();

    await expect(page.getByText(/Habit saved/)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Read' })).toBeVisible();
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    // The saved card matches the preview.
    await expect(page.getByText('I will read 10 pages at 21:30 in bed.')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(3 * 60_000);

    await mainNav(page).getByRole('link', { name: 'Today' }).click();
    const today = page.getByRole('list', { name: 'Active habits' });
    await expect(today.getByRole('link', { name: /Read/ })).toBeVisible();
    await expect(today.getByText('21:30 · bed')).toBeVisible();
  });

  test('save is blocked with a helpful message until the intention and 2-minute version are there', async ({
    page,
  }) => {
    await signUp(page);
    await page.goto('/habits/new');
    await page.getByRole('radio', { name: 'Skip for now' }).check();
    await next(page);
    await page.getByLabel('Habit name').fill('Meditate');
    await next(page);
    await step(page, 'Obvious');
    await next(page);
    await expect(page.getByText('What will you do?')).toBeVisible();
    await step(page, 'Obvious');
  });

  test('choosing "break" inverts every law', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/new');
    await page.getByRole('radio', { name: 'Skip for now' }).check();
    await next(page);
    await page.getByRole('radio', { name: 'Break a habit' }).check();
    const steps = page.getByRole('navigation', { name: 'Designer steps' });
    for (const law of ['Invisible', 'Unattractive', 'Difficult', 'Unsatisfying']) {
      await expect(steps.getByRole('button', { name: new RegExp(law) })).toBeVisible();
    }
    await page.getByLabel('Habit to break').fill('No phone in bed');
    await next(page);
    await step(page, 'Invisible');
    await expect(page.getByText(/how will you remove or hide the cue/i)).toBeVisible();
  });

  test('the wizard draft survives a page reload', async ({ page }) => {
    await signUp(page);
    await page.goto('/habits/new');
    await page.getByLabel('Identity statement').fill('I am a writer');
    await next(page);
    await page.getByLabel('Habit name').fill('Journal');

    await page.reload();
    await expect(page.getByText('We restored your unsaved draft.')).toBeVisible();
    await expect(page.getByLabel('Habit name')).toHaveValue('Journal');
    await page.getByRole('button', { name: /1\. Identity/ }).click();
    await expect(page.getByLabel('Identity statement')).toHaveValue('I am a writer');
  });

  test('pause, archive and restore; archived habits are not on Today', async ({ page }) => {
    await signUp(page);
    await designBuildHabit(page, { name: 'Stretch' });
    await page.getByRole('button', { name: 'Save habit' }).click();
    await expect(page.getByText(/Habit saved/)).toBeVisible();

    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByText(/Paused: no days are due/)).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByText(/Archived: hidden from Today/)).toBeVisible();
    await expect(syncStatus(page, 'Synced')).toBeVisible();

    await page.reload();
    await expect(page.getByText(/Archived: hidden from Today/)).toBeVisible();
    await mainNav(page).getByRole('link', { name: 'Today' }).click();
    await expect(page.getByText(/No active habits yet/)).toBeVisible();

    await mainNav(page).getByRole('link', { name: 'Habits' }).click();
    await page.getByRole('radio', { name: 'Archived (1)' }).check();
    await page.getByRole('button', { name: 'Restore Stretch' }).click();
    await mainNav(page).getByRole('link', { name: 'Today' }).click();
    await expect(
      page.getByRole('list', { name: 'Active habits' }).getByRole('link', { name: /Stretch/ }),
    ).toBeVisible();
  });
});

test.describe('Habit Designer across devices', () => {
  test('a habit created on the phone appears on the laptop after opening the app there', async ({
    page: phone,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);
    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email, '/habits');
    await expect(laptop.getByRole('heading', { name: 'Design your first habit' })).toBeVisible();

    await designBuildHabit(phone, { identity: 'I am a runner', name: 'Morning run' });
    await phone.getByRole('button', { name: 'Save habit' }).click();
    await expect(syncStatus(phone, 'Synced')).toBeVisible();

    await returnToTab(laptop);
    const group = laptop.getByRole('region', { name: 'I am a runner' });
    await expect(group.getByRole('link', { name: /Morning run/ })).toBeVisible();
    await laptopContext.close();
  });

  test('editing the same habit on two devices at once shows the conflict prompt', async ({
    page: phone,
    browser,
    baseURL,
  }) => {
    const email = await signUp(phone);
    await designBuildHabit(phone, { name: 'Read' });
    await phone.getByRole('button', { name: 'Save habit' }).click();
    await expect(syncStatus(phone, 'Synced')).toBeVisible();
    const habitUrl = new URL(phone.url()).pathname;

    const laptopContext = await newLaptop(browser, baseURL);
    const laptop = await laptopContext.newPage();
    await logIn(laptop, email, `${habitUrl}/edit`);
    await step(laptop, 'Basics');

    // Both devices edit the name; the phone saves first.
    await phone.goto(`${habitUrl}/edit`);
    await phone.getByLabel('Habit name').fill('Read on the phone');
    await phone.getByRole('button', { name: /Habit Card/ }).click();
    await phone.getByRole('button', { name: 'Save changes' }).click();
    await expect(phone.getByRole('heading', { level: 1, name: 'Read on the phone' })).toBeVisible();
    await expect(syncStatus(phone, 'Synced')).toBeVisible();

    await laptop.getByLabel('Habit name').fill('Read on the laptop');
    await laptop.getByRole('button', { name: /Habit Card/ }).click();
    await laptop.getByRole('button', { name: 'Save changes' }).click();

    // Not silently overwritten: the laptop is asked.
    const dialog = laptop.getByRole('alertdialog', { name: 'Updated on another device' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep my changes' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      laptop.getByRole('heading', { level: 1, name: 'Read on the laptop' }),
    ).toBeVisible();
    await expect(syncStatus(laptop, 'Synced')).toBeVisible();

    await returnToTab(phone);
    await expect(
      phone.getByRole('heading', { level: 1, name: 'Read on the laptop' }),
    ).toBeVisible();
    await laptopContext.close();
  });
});
