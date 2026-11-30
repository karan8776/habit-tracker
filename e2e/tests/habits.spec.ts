import { join } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  build,
  centreOf,
  range,
  scrollPageTo,
  seedAccount,
  settledTop,
  syncStatus,
  touchDrag,
  touchPoint,
} from './helpers.js';

/**
 * The Habits list (docs/08-mobile-app-experience.md, UX-6): cards with the last 7 days,
 * consistency and never miss twice, identity headers with their votes, the segmented filter, "+",
 * hold and drag to reorder (with real touch input on a phone), Move up / Move down from a card's
 * actions (the keyboard and screen-reader path) and pull to refresh.
 */
const OUT = join(import.meta.dirname, '..', 'screenshots');

const READ = build('Read', '📖', 'blue', '21:30', 'bed', 'Read one page');
const RUN = build('Run', '🏃', 'teal', '07:00', 'the park', 'Put on running shoes');
const STRETCH = build('Stretch', '🧘', 'violet', '07:30', 'the living room', 'One stretch');

/** Three habits voting for one identity: Read, Run, Stretch, in that order. */
async function seedThree(page: Page) {
  const api = await seedAccount(page.request, 'habits');
  const identityId = await api.identity('I am someone who looks after myself');
  const read = await api.habit({ ...READ, identityId });
  const run = await api.habit({ ...RUN, identityId });
  const stretch = await api.habit({ ...STRETCH, identityId });
  return { api, identityId, read, run, stretch };
}

/**
 * Opens Habits once its list has loaded and stopped moving. The list shows before the check-ins;
 * when they come, each card gets its last 7 days and each identity its votes, so the cards grow
 * and slide down (more with a wider font). A test that measures where a card is, or that changes
 * the habits from "another device", waits for that first.
 */
async function openHabits(page: Page) {
  await page.goto('/habits');
  await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
  const lastSevenDays = page.getByRole('img', { name: /^Last 7 days/ });
  await expect(lastSevenDays.first()).toBeVisible();
  await settledTop(lastSevenDays.last());
}

const group = (page: Page) =>
  page.getByRole('region', { name: 'I am someone who looks after myself' });

/** The habits' names in the order the list shows them. */
const order = (page: Page) =>
  group(page)
    .getByRole('listitem')
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.textContent?.replace(/^\S+\s/, '')));

const card = (page: Page, name: string): Locator =>
  group(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name, exact: true }) });

test('cards show the last 7 days, consistency and never miss twice; identities their votes', async ({
  page,
}) => {
  const { api, read, run } = await seedThree(page);
  // Read every day but yesterday and the day before (never miss twice → restart small);
  // Run every day but yesterday.
  await api.entries(read, range(-6, -3));
  await api.entries(run, [...range(-6, -2)]);
  await openHabits(page);

  const readCard = card(page, 'Read');
  await expect(readCard.getByRole('img', { name: /^Last 7 days: / })).toBeVisible();
  await expect(readCard.getByRole('img', { name: /today not logged yet$/ })).toBeVisible();
  await expect(readCard.getByText('Restart small')).toBeVisible();
  await expect(readCard.getByText('67% consistency, last 30 days')).toBeAttached();
  await expect(card(page, 'Run').getByText('Never miss twice')).toBeVisible();
  await expect(card(page, 'Run').getByText('83% consistency, last 30 days')).toBeAttached();
  await expect(group(page).getByText('9 votes')).toBeVisible();

  // The filter: Paused and Archived are empty, and the URL remembers the choice.
  await page.getByRole('radio', { name: 'Paused (0)' }).check();
  await expect(page).toHaveURL(/\?show=paused$/);
  await expect(page.getByText(/No paused habits/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Paused (0)' })).toBeChecked();
});

test('Move up and Move down in a card’s actions reorder it (keyboard and screen readers)', async ({
  page,
}) => {
  await seedThree(page);
  await openHabits(page);
  await expect.poll(() => order(page)).toEqual(['Read', 'Run', 'Stretch']);

  // With the keyboard: ⋯, then the action.
  await card(page, 'Read').getByRole('button', { name: 'More options for Read' }).focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Read' });
  await expect(sheet.getByRole('button', { name: 'Move up' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Move down' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => order(page)).toEqual(['Run', 'Read', 'Stretch']);

  // Saved: it's the order after a reload too.
  await expect(syncStatus(page, 'Synced').first()).toBeAttached();
  await page.reload();
  await expect.poll(() => order(page)).toEqual(['Run', 'Read', 'Stretch']);
});

test('"+" offers a new habit or a new identity', async ({ page }) => {
  await seedThree(page);
  await openHabits(page);
  await page.getByRole('button', { name: 'New habit or identity' }).click();
  const sheet = page.getByRole('dialog', { name: 'Create' });
  await expect(sheet.getByRole('link', { name: 'New habit' })).toBeVisible();
  await sheet.getByRole('link', { name: 'New identity' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New identity' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

/**
 * Waits for a held card to lift (the long press, 500 ms), before the finger moves or lets go: on
 * a busy machine the press's timer can fire late, and a finger moved before it is a scroll.
 */
const lifted = (item: Locator) => expect(item).toHaveAttribute('data-lifted', 'true');

test.describe('on a phone, with motion on', () => {
  test.skip(({ isMobile }) => !isMobile, 'Touch gestures are for phones');
  test.use({ reducedMotion: 'no-preference' });

  test('hold a card and drag it to reorder; a quick drag doesn’t, and pull to refresh stays out', async ({
    page,
  }) => {
    await seedThree(page);
    await openHabits(page);
    await expect.poll(() => order(page)).toEqual(['Read', 'Run', 'Stretch']);
    const saves: string[] = [];
    let refetches = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/habits/order')) {
        saves.push(request.postData() ?? '');
      }
      // Pull to refresh refetches everything on screen (a reorder changes only the habits).
      if (request.method() === 'GET' && request.url().endsWith('/identities')) refetches++;
    });

    // A quick drag without holding is a scroll, not a move.
    const stretch = await touchPoint(card(page, 'Stretch').getByRole('link'));
    const readBox = (await card(page, 'Read').boundingBox())!;
    await touchDrag(page, stretch, { x: stretch.x, y: readBox.y }, 10, 16);
    await expect.poll(() => order(page)).toEqual(['Read', 'Run', 'Stretch']);

    // Held, then dragged below Stretch: Read lifts, the others make room, and it's saved once.
    // The finger goes down at the top of the page, which would otherwise be a pull to refresh.
    const read = await touchPoint(card(page, 'Read').getByRole('link'));
    const stretchBox = (await card(page, 'Stretch').boundingBox())!;
    await touchDrag(
      page,
      read,
      { x: read.x, y: stretchBox.y + stretchBox.height * 0.8 },
      24,
      30,
      () => lifted(card(page, 'Read')),
    );
    await expect.poll(() => order(page)).toEqual(['Run', 'Stretch', 'Read']);
    await expect.poll(() => saves).toEqual([expect.stringContaining('"ids"')]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForTimeout(800); // a pull would have refetched by now
    expect(refetches).toBe(0);
    await page.reload();
    await expect.poll(() => order(page)).toEqual(['Run', 'Stretch', 'Read']);
  });

  test('the page doesn’t scroll under a lifted card', async ({ page }) => {
    const { api } = await seedThree(page);
    // A second identity with enough habits to make the page scroll.
    const other = await api.identity('I am a reader');
    for (const name of ['Poems', 'Essays', 'News', 'Letters', 'Comics']) {
      await api.habit({
        ...build(name, '📚', 'amber', '20:00', 'the sofa', 'One line'),
        identityId: other,
      });
    }
    await openHabits(page);
    const reader = page.getByRole('region', { name: 'I am a reader' });
    await expect(reader.getByRole('link', { name: 'Comics', exact: true })).toBeVisible();
    await scrollPageTo(page, 120);

    const item = (name: string) =>
      reader.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });
    const poems = await touchPoint(reader.getByRole('link', { name: 'Poems', exact: true }));
    const news = (await item('News').boundingBox())!;
    await touchDrag(page, poems, { x: poems.x, y: news.y + news.height * 0.7 }, 20, 30, () =>
      lifted(item('Poems')),
    );

    await expect
      .poll(() =>
        reader
          .getByRole('listitem')
          .getByRole('link')
          .evaluateAll((links) => links.map((link) => link.textContent?.replace(/^\S+\s/, ''))),
      )
      .toEqual(['Essays', 'News', 'Poems', 'Letters', 'Comics']);
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(120);
  });

  test('hold a card and let go: its actions open', async ({ page }) => {
    await seedThree(page);
    await openHabits(page);
    const run = await touchPoint(card(page, 'Run').getByRole('link'));
    await touchDrag(page, run, run, 1, 0, () => lifted(card(page, 'Run')));
    await expect(page.getByRole('dialog', { name: 'Run' })).toBeVisible();
    await expect(page).toHaveURL(/\/habits$/); // the release didn't open the habit
  });

  test('pull the list down to sync', async ({ page }) => {
    const { api, identityId } = await seedThree(page);
    await openHabits(page);
    // Another device adds a habit.
    await api.habit({
      ...build('Meditate', '🪷', 'pink', '07:45', 'the sofa', 'One breath'),
      identityId,
    });
    const top = await centreOf(page.getByRole('radio', { name: 'Active (3)' }));
    await touchDrag(page, top, { x: top.x, y: top.y + 240 }, 20, 16);
    await expect(page.locator('[data-pull-to-refresh] + p[role="status"]')).toHaveText('Synced');
    await expect(page.getByRole('radio', { name: 'Active (4)' })).toBeAttached();
    await expect(card(page, 'Meditate')).toBeVisible();
  });

  test('screenshots of the Habits list', async ({ page }) => {
    const { api, read, run } = await seedThree(page);
    await api.entries(read, range(-6, -3));
    await api.entries(run, range(-6, -2));
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await openHabits(page);
      await expect(card(page, 'Read').getByText('Restart small')).toBeVisible();
      await page.screenshot({
        path: join(OUT, `${theme}-3b-habits-cards.png`),
        animations: 'disabled',
      });
      // Read held up and dragged a little (motion on, so it lifts), then put back.
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const from = await touchPoint(card(page, 'Read').getByRole('link'));
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      await lifted(card(page, 'Read'));
      for (let step = 1; step <= 10; step++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: from.x, y: from.y + step * 4 }],
        });
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(400); // the lift settles
      await page.screenshot({ path: join(OUT, `${theme}-3c-habits-drag.png`) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(() => order(page)).toEqual(['Read', 'Run', 'Stretch']);

      await page.getByRole('button', { name: 'New habit or identity' }).click();
      await expect(page.getByRole('dialog', { name: 'Create' })).toBeVisible();
      await page.screenshot({
        path: join(OUT, `${theme}-3d-habits-create.png`),
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });
});

test('the segmented filter is usable with the arrow keys', async ({ page }) => {
  await seedThree(page);
  await openHabits(page);
  const active = page.getByRole('radio', { name: 'Active (3)' });
  await active.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Paused (0)' })).toBeChecked();
  await expect(page).toHaveURL(/\?show=paused$/);
});
