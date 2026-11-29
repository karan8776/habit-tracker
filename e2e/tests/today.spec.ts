import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { mainNav, PASSWORD, scrollPageTo, uniqueEmail } from './helpers.js';

/**
 * UX-4 "done when" (docs/08-mobile-app-experience.md §6): on a 393 × 852 phone screen with two
 * never-miss-twice cards, the first habit is visible without scrolling. The account is filled
 * through the API (six habits, a week of check-ins), then Today is photographed, light and dark,
 * with the other phone screenshots (`e2e/screenshots`).
 */
const OUT = join(import.meta.dirname, '..', 'screenshots');

test.use({ viewport: { width: 393, height: 852 } });

const pad = (n: number) => String(n).padStart(2, '0');
/** The device's calendar day, `offset` days from today (the browser uses the same time zone). */
function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Signs up through the API (the refresh cookie lands in the page's browser context). */
async function seedAccount(request: APIRequestContext) {
  const register = await request.post('/api/v1/auth/register', {
    data: {
      email: uniqueEmail('today'),
      password: PASSWORD,
      name: 'Demo',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  expect(register.ok(), await register.text()).toBe(true);
  const { accessToken } = (await register.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };

  return {
    async habit(fields: Record<string, unknown>): Promise<string> {
      const id = randomUUID();
      const response = await request.put(`/api/v1/habits/${id}`, {
        headers,
        data: {
          startDate: day(-6),
          measure: { type: 'check' },
          schedule: { type: 'daily' },
          ...fields,
        },
      });
      expect(response.ok(), await response.text()).toBe(true);
      return id;
    },
    async entries(habitId: string, days: number[], status = 'done', value?: number) {
      for (const offset of days) {
        const response = await request.put(`/api/v1/habits/${habitId}/entries/${day(offset)}`, {
          headers,
          data: { status, value },
        });
        expect(response.ok(), await response.text()).toBe(true);
      }
    },
  };
}

const build = (
  name: string,
  icon: string,
  color: string,
  time: string,
  location: string,
  twoMinuteVersion: string,
) => ({
  kind: 'build',
  name,
  icon,
  color,
  design: {
    obvious: { implementationIntention: { behavior: name.toLowerCase(), time, location } },
    easy: { twoMinuteVersion },
  },
});

test('Today on a phone: two never-miss-twice cards, and the first habit above the fold', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'A phone layout');

  const api = await seedAccount(page.request);
  // Missed yesterday only: "Never miss twice".
  const run = await api.habit(
    build('Morning run', '🏃', 'teal', '07:00', 'the park', 'Put on running shoes'),
  );
  await api.entries(run, range(-6, -2));
  // Done every day, today too: tinted, with a streak.
  const meditate = await api.habit(
    build('Meditate', '🧘', 'violet', '07:30', 'living room', 'One deep breath'),
  );
  await api.entries(meditate, range(-6, 0));
  // Missed three days in a row: "Restart small".
  const stretch = await api.habit(
    build('Stretch', '🤸', 'green', '12:30', 'the office', 'One stretch'),
  );
  await api.entries(stretch, range(-6, -4));
  // A count habit, part done today: its ring shows 4 of 10.
  const read = await api.habit({
    ...build('Read', '📖', 'blue', '21:30', 'bed', 'Read one page'),
    measure: { type: 'count', target: 10, unit: 'pages' },
  });
  await api.entries(read, range(-6, -1), 'done', 10);
  await api.entries(read, [0], 'minimum', 4);
  // A weekly target, started today (so no past week can be a miss).
  await api.habit({
    ...build('Strength', '🏋️', 'orange', '18:00', 'the gym', 'One push-up'),
    schedule: { type: 'timesPerWeek', times: 3 },
    startDate: day(0),
  });
  // A break habit with no time: Anytime.
  const phone = await api.habit({
    kind: 'break',
    name: 'No phone in bed',
    icon: '📵',
    color: 'pink',
    design: { obvious: { environmentCue: 'Charge it in the kitchen' } },
  });
  await api.entries(phone, range(-6, -1));

  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page.getByText(/^Good (morning|afternoon|evening), Demo$/)).toBeVisible();
    // Meditate, and Read's 4 pages (below the target: the 2-minute version, which counts).
    await expect(page.getByText('2 of 6 done today')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Never miss twice: Morning run' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Restart small: Stretch' })).toBeVisible();

    // The first habit's check button is on the first screen, clear of the tab bar.
    const check = page.getByRole('button', { name: 'Mark Morning run done' });
    const [checkBox, tabBar] = await Promise.all([
      check.boundingBox(),
      mainNav(page).boundingBox(),
    ]);
    expect(checkBox && tabBar).toBeTruthy();
    expect(checkBox!.y + checkBox!.height).toBeLessThanOrEqual(tabBar!.y);

    await page.screenshot({
      path: join(OUT, `${theme}-1b-today-layout.png`),
      animations: 'disabled',
    });

    // Further down: the counted habit's ring, the weekly dots and the break habit.
    const bottom = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    await scrollPageTo(page, bottom);
    await expect(page.getByRole('button', { name: 'Mark No phone in bed clean' })).toBeInViewport();
    await page.screenshot({
      path: join(OUT, `${theme}-1d-today-scrolled.png`),
      animations: 'disabled',
    });
    await scrollPageTo(page, 0);

    // A card opens to show its message and its other actions.
    const runCard = page.getByRole('region', { name: 'Never miss twice: Morning run' });
    await runCard.getByRole('button', { name: 'Never miss twice · Morning run' }).click();
    await expect(
      runCard.getByText('Do the 2-minute version today: Put on running shoes.', { exact: false }),
    ).toBeVisible();
    await expect(
      runCard.getByRole('button', { name: 'What got in the way of Morning run?' }),
    ).toBeVisible();
    await page.screenshot({
      path: join(OUT, `${theme}-1c-today-card-open.png`),
      animations: 'disabled',
    });
  }
});
