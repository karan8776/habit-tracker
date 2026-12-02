import type { Habit, HabitEntry, Measure, Schedule } from '@habit/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import { testEntry, type TrackerState, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

/* Today (docs/modules/02-tracker.md §7). The device's date is Tuesday 10 November 2026. */

const runner = testIdentity();

function habit(
  id: string,
  name: string,
  {
    schedule = { type: 'daily' },
    measure = { type: 'check' },
    time = '08:00',
    ...overrides
  }: Partial<Habit> & { schedule?: Schedule; measure?: Measure; time?: string | null } = {},
): Habit {
  const base = testHabit();
  const startDate = overrides.startDate ?? '2026-11-02';
  return {
    ...base,
    id,
    name,
    icon: null,
    schedule,
    scheduleHistory: [{ from: startDate, schedule }],
    measure,
    levelHistory: [{ date: startDate, level: 1, measure }],
    startDate,
    design: {
      ...base.design,
      obvious: {
        ...base.design.obvious,
        habitStack: undefined,
        implementationIntention:
          time === null ? undefined : { behavior: name, time, location: 'the park' },
      },
    },
    ...overrides,
  };
}

const run = habit('11111111-1111-4111-8111-111111111111', 'Morning run', {
  time: '07:00',
  identityId: runner.id,
});
const pushUps = habit('22222222-2222-4222-8222-222222222222', 'Push-ups', {
  time: '18:00',
  measure: { type: 'count', target: 20, unit: 'push-ups' },
  sortOrder: 1,
});
const phone = habit('33333333-3333-4333-8333-333333333333', 'No phone in bed', {
  kind: 'break',
  time: null,
  design: {
    obvious: { environmentCue: 'Charge it in the kitchen' },
    attractive: {},
    easy: { frictionReducers: [] },
    satisfying: {},
  },
  sortOrder: 2,
});
const monWedFri = habit('44444444-4444-4444-8444-444444444444', 'Swim', {
  schedule: { type: 'specificDays', days: [1, 3, 5] },
  time: '06:00',
});
const paused = habit('55555555-5555-4555-8555-555555555555', 'Paused one', {
  status: 'paused',
  pausePeriods: [{ from: '2026-11-05' }],
  time: '06:00',
});

/** Morning run done on Sun 8 and Mon 9; the break habit logged clean yesterday. */
const recent: HabitEntry[] = [
  testEntry(run.id, '2026-11-08', 'done'),
  testEntry(run.id, '2026-11-09', 'done'),
  testEntry(phone.id, '2026-11-09', 'done'),
];

function setup(state: Partial<TrackerState> = {}) {
  const backend = trackerRoutes({
    identities: [runner],
    habits: [run, pushUps, phone, monWedFri, paused],
    entries: recent,
    ...state,
  });
  const api = signedInApi(backend.routes);
  return { api, backend };
}

const todayList = () => screen.findByRole('list', { name: 'Today’s habits' });
const toasts = () => screen.getByRole('region', { name: 'Notifications' });

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

beforeEach(() => {
  // Only the clock is fake: timers (and so React, the outbox and user-event) run for real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 10, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Today', () => {
  it('shows exactly the habits due today, with their cue, ordered by time', async () => {
    const { api } = setup();
    renderApp('/');
    const items = within(await todayList()).getAllByRole('listitem');
    expect(items.map((item) => within(item).getAllByRole('link')[0]!.textContent)).toEqual([
      'Morning run',
      'Push-ups',
      'No phone in bed',
    ]);
    expect(within(items[0]!).getByText('7:00 · the park')).toBeInTheDocument();
    expect(screen.getByText('0 of 3 done today')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    // Everything comes in one pull (full sync), the first one without a cursor.
    expect(api.callsTo('GET /sync/pull')[0]!.query.get('cursor')).toBeNull();
    expect(api.callsTo('GET /entries')).toHaveLength(0);
  });

  it('done is one tap: it shows at once, with the streak and the identity vote, and can be undone', async () => {
    const { api, backend } = setup();
    renderApp('/');
    await todayList();

    const check = screen.getByRole('button', { name: 'Mark Morning run done' });
    await userEvent.click(check);
    expect(check).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('1 of 3 done today')).toBeInTheDocument();
    expect(within(toasts()).getByText('🔥 3 · +1 vote for I am a runner')).toBeInTheDocument();
    await waitFor(() =>
      expect(backend.state.entries).toContainEqual(
        expect.objectContaining({ habitId: run.id, date: '2026-11-10', status: 'done' }),
      ),
    );
    expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]).toMatchObject({
      path: `/habits/${run.id}/entries/2026-11-10`,
      body: { status: 'done', value: null, note: null, skipReason: null },
    });

    await userEvent.click(within(toasts()).getByRole('button', { name: 'Undo' }));
    expect(check).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() =>
      expect(api.callsTo('DELETE /habits/:habitId/entries/:date')).toHaveLength(1),
    );
  });

  it('tapping a completed habit again undoes it', async () => {
    const { api } = setup({ entries: [...recent, testEntry(run.id, '2026-11-10', 'done')] });
    renderApp('/');
    await todayList();
    const check = screen.getByRole('button', { name: 'Mark Morning run done' });
    expect(check).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(check);
    expect(check).toHaveAttribute('aria-pressed', 'false');
    expect(within(toasts()).getByText('Check-in removed.')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('DELETE /habits/:habitId/entries/:date')).toHaveLength(1),
    );
  });

  it('a count habit opens the number pad; below the target counts as the 2-minute version', async () => {
    const { api } = setup();
    renderApp('/');
    await todayList();
    await userEvent.click(screen.getByRole('button', { name: 'Log Push-ups' }));
    const pad = screen.getByRole('dialog', { name: 'Push-ups' });
    expect(within(pad).getByLabelText('How many push-ups?')).toHaveFocus();
    await userEvent.type(within(pad).getByLabelText('How many push-ups?'), '12');
    await userEvent.click(within(pad).getByRole('button', { name: 'Log it' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('2-minute version · 12 / 20 push-ups')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]?.body).toEqual({
        status: 'minimum',
        value: 12,
        note: null,
        skipReason: null,
      }),
    );

    // The target in one tap is a full "done" (UX-5: the tile logs it, no "Log it" needed).
    await userEvent.click(screen.getByRole('button', { name: 'More options for Push-ups' }));
    await userEvent.click(screen.getByRole('button', { name: /Log a number/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Log the target: 20 push-ups' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Done · 20 / 20 push-ups')).toBeInTheDocument();
  });

  it('the number sheet steps with − and +, and logs the 2-minute version in one tap', async () => {
    const { api } = setup();
    renderApp('/');
    await todayList();
    await userEvent.click(screen.getByRole('button', { name: 'Log Push-ups' }));
    const pad = screen.getByRole('dialog', { name: 'Push-ups' });
    const field = within(pad).getByLabelText('How many push-ups?');
    const less = within(pad).getByRole('button', { name: 'One less' });
    const more = within(pad).getByRole('button', { name: 'One more' });
    expect(less).toBeDisabled();
    await userEvent.click(more);
    await userEvent.click(more);
    await userEvent.click(more);
    await userEvent.click(less);
    expect(field).toHaveValue(2);
    expect(within(pad).getByRole('button', { name: 'Log it' })).toBeEnabled();

    await userEvent.click(within(pad).getByRole('button', { name: 'Log the 2-minute version' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('2-minute version logged')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]?.body).toEqual({
        status: 'minimum',
        value: null,
        note: null,
        skipReason: null,
      }),
    );
  });

  it('⋯ offers the 2-minute version, skip with a reason, I slipped and a note', async () => {
    const { api } = setup();
    renderApp('/');
    await todayList();
    const more = () =>
      userEvent.click(screen.getByRole('button', { name: 'More options for Morning run' }));
    const sent = () => api.callsTo('PUT /habits/:habitId/entries/:date').map((call) => call.body);

    await more();
    await userEvent.click(screen.getByRole('button', { name: /Did the 2-minute version/ }));
    expect(await screen.findByText('2-minute version logged')).toBeInTheDocument();
    expect(within(toasts()).getByText(/The 2-minute version counts\./)).toBeInTheDocument();

    await more();
    await userEvent.click(screen.getByRole('button', { name: /^Skip/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Sick' }));
    await userEvent.click(screen.getByRole('button', { name: 'Skip the day' }));
    expect(await screen.findByText('Skipped · Sick')).toBeInTheDocument();
    // A skip is neutral: it leaves the day's count.
    expect(screen.getByText('0 of 2 done today')).toBeInTheDocument();

    await more();
    await userEvent.click(screen.getByRole('button', { name: /I slipped/ }));
    expect(await screen.findByText('Missed')).toBeInTheDocument();
    expect(within(toasts()).getByText(/Missing once is an accident/)).toBeInTheDocument();
    // Then the slip-up flow opens (Module 3); it can be left for later.
    const slipSheet = await screen.findByRole('dialog', { name: 'What got in the way?' });
    await userEvent.click(within(slipSheet).getByRole('button', { name: 'Cancel' }));

    await more();
    await userEvent.click(screen.getByRole('button', { name: /Add note/ }));
    await userEvent.type(screen.getByLabelText('Note'), 'Rain all day');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('“Rain all day”')).toBeInTheDocument();

    await waitFor(() => expect(sent()).toHaveLength(4));
    expect(sent()).toEqual([
      { status: 'minimum', value: null, note: null, skipReason: null },
      { status: 'skipped', value: null, note: null, skipReason: 'Sick' },
      { status: 'missed', value: null, note: null, skipReason: null },
      { status: 'missed', value: null, note: 'Rain all day', skipReason: null },
    ]);
  });

  it('closes the sheet with Escape, returning focus to the button', async () => {
    setup();
    renderApp('/');
    await todayList();
    const more = screen.getByRole('button', { name: 'More options for Morning run' });
    await userEvent.click(more);
    expect(screen.getByRole('dialog', { name: 'Morning run' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });
});

describe('Never miss twice', () => {
  it('after one missed day: the banner with the 2-minute version; “Do it” clears it', async () => {
    const { api } = setup({ entries: [testEntry(run.id, '2026-11-08', 'done')] });
    renderApp('/');
    const banner = await screen.findByRole('region', { name: 'Never miss twice: Morning run' });
    expect(banner).toHaveTextContent(
      'You missed “Morning run” yesterday. Do the 2-minute version today: Put on running shoes.',
    );
    await userEvent.click(
      within(banner).getByRole('button', { name: 'Do the 2-minute version of Morning run' }),
    );
    expect(
      screen.queryByRole('region', { name: 'Never miss twice: Morning run' }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]?.body).toMatchObject({
        status: 'minimum',
      }),
    );
  });

  it('after two: a calm “restart small” card with a way to redesign the habit', async () => {
    setup({ entries: [testEntry(run.id, '2026-11-07', 'done')] });
    renderApp('/');
    const card = await screen.findByRole('region', { name: 'Restart small: Morning run' });
    // Push-ups needs a card too: with two, each is one line until it's opened (UX-4).
    await userEvent.click(
      within(card).getByRole('button', { name: 'Restart small · Morning run' }),
    );
    expect(card).toHaveTextContent('Missing twice is the start of a new habit.');
    expect(within(card).getByRole('link', { name: 'Redesign the habit' })).toHaveAttribute(
      'href',
      `/habits/${run.id}/edit`,
    );
  });

  it('a break habit asks about yesterday instead of counting it as a miss', async () => {
    const { api } = setup({ entries: [testEntry(phone.id, '2026-11-08', 'done')] });
    renderApp('/');
    await todayList();
    expect(screen.queryByRole('region', { name: /No phone in bed/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'No phone in bed yesterday: clean' }));
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]?.path).toBe(
        `/habits/${phone.id}/entries/2026-11-09`,
      ),
    );
    expect(screen.queryByText('Log yesterday?')).not.toBeInTheDocument();
  });
});

describe('Layout (docs/08-mobile-app-experience.md §4.2)', () => {
  it('the header: a greeting, the day’s progress and this week, a day at a time', async () => {
    setup();
    renderApp('/');
    await todayList();
    expect(screen.getByText('Good morning, Karan')).toBeInTheDocument();
    const week = screen.getByRole('list', { name: 'This week' });
    const days = within(week).getAllByRole('listitem');
    // Weeks start on Monday. On Monday 9 the run and the break habit were done; Push-ups and the
    // Mon/Wed/Fri swim weren't.
    expect(days.map((day) => day.textContent)).toEqual([
      'MMonday: 2 of 4 done',
      'TTuesday: 0 of 3 done',
      'WWednesday: to come',
      'TThursday: to come',
      'FFriday: to come',
      'SSaturday: to come',
      'SSunday: to come',
    ]);
    expect(days[1]).toHaveAttribute('aria-current', 'date');

    await userEvent.click(screen.getByRole('button', { name: 'Mark Morning run done' }));
    expect(screen.getByText('1 of 3 done today')).toBeInTheDocument();
    expect(days[1]).toHaveTextContent('Tuesday: 1 of 3 done');
  });

  it('the quote of the day is one line until it’s tapped', async () => {
    setup();
    renderApp('/');
    await todayList();
    const quote = screen.getByRole('button', { name: /^“.+”$/ });
    expect(quote).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(quote);
    expect(quote).toHaveAttribute('aria-expanded', 'true');
  });

  it('habits are in sections by the time of day, each heading with its first habit', async () => {
    const lunch = habit('66666666-6666-4666-8666-666666666666', 'Walk after lunch', {
      time: '12:30',
    });
    setup({ habits: [run, pushUps, phone, lunch] });
    renderApp('/');
    const items = within(await todayList()).getAllByRole('listitem');
    expect(
      items.map((item) => [
        within(item).queryByRole('heading', { level: 2 })?.textContent,
        within(item).getAllByRole('link')[0]!.textContent,
      ]),
    ).toEqual([
      ['Morning', 'Morning run'],
      ['Afternoon', 'Walk after lunch'],
      ['Evening', 'Push-ups'],
      ['Anytime', 'No phone in bed'],
    ]);
  });

  it('a timesPerWeek habit shows its week as dots', async () => {
    const strength = habit('77777777-7777-4777-8777-777777777777', 'Strength', {
      schedule: { type: 'timesPerWeek', times: 3 },
    });
    setup({ habits: [strength], entries: [testEntry(strength.id, '2026-11-09', 'done')] });
    renderApp('/');
    const card = within(await todayList()).getByRole('listitem');
    expect(card).toHaveTextContent('1 / 3 this week');
  });

  it('two never-miss-twice cards are one line each, with “Do it”; one opens on tap', async () => {
    setup({ entries: [testEntry(run.id, '2026-11-08', 'done')] });
    renderApp('/');
    const runCard = await screen.findByRole('region', { name: 'Never miss twice: Morning run' });
    const pushUpsCard = screen.getByRole('region', { name: 'Restart small: Push-ups' });
    for (const card of [runCard, pushUpsCard]) {
      expect(within(card).getByRole('button', { name: /^Do the 2-minute version/ })).toBeVisible();
      expect(within(card).queryByRole('button', { name: /What got in the way/ })).toBeNull();
    }
    const toggle = within(runCard).getByRole('button', { name: 'Never miss twice · Morning run' });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(runCard).getByRole('button', { name: 'What got in the way of Morning run?' }),
    ).toBeVisible();
    await userEvent.click(toggle);
    expect(within(runCard).queryByRole('button', { name: /What got in the way/ })).toBeNull();
  });

  it('a single card starts open, with its message and actions', async () => {
    // Only Push-ups (never logged) needs a card.
    setup();
    renderApp('/');
    const card = await screen.findByRole('region', { name: 'Restart small: Push-ups' });
    expect(within(card).getByText(/Missing twice is the start of a new habit/)).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Redesign the habit' })).toBeVisible();
  });

  it('three or more never-miss-twice cards collapse into “3 habits need you”', async () => {
    const stretch = habit('66666666-6666-4666-8666-666666666666', 'Stretch', { time: '07:30' });
    setup({ habits: [run, stretch, pushUps], entries: [] });
    renderApp('/');
    const group = await screen.findByRole('region', { name: '3 habits need you' });
    expect(screen.queryByRole('region', { name: /Morning run/ })).not.toBeInTheDocument();
    await userEvent.click(within(group).getByRole('button', { name: /3 habits need you/ }));
    for (const name of ['Morning run', 'Stretch', 'Push-ups']) {
      const card = within(group).getByRole('region', { name: `Restart small: ${name}` });
      expect(
        within(card).getByRole('button', { name: `Do the 2-minute version of ${name}` }),
      ).toBeVisible();
    }
  });

  it('all done: the ring is full and a card says it’s a vote for who you’re becoming', async () => {
    setup({
      entries: [
        ...recent,
        testEntry(run.id, '2026-11-10', 'done'),
        testEntry(pushUps.id, '2026-11-10', 'done', { value: 20 }),
        testEntry(phone.id, '2026-11-10', 'done'),
      ],
    });
    renderApp('/');
    await todayList();
    expect(screen.getByText('All 3 done today')).toBeInTheDocument();
    expect(screen.getByText(/That’s a vote for who you’re becoming/)).toBeInTheDocument();
  });

  it('nothing due today: a calm card', async () => {
    setup({ habits: [monWedFri] });
    renderApp('/');
    expect(await screen.findByText('Nothing is due today.')).toBeInTheDocument();
    expect(screen.getByText('Rest is part of the plan: see you tomorrow.')).toBeInTheDocument();
  });
});

describe('Feedback', () => {
  it('the 7th completion opens a celebration sheet; the check-in’s toast stays, with Undo', async () => {
    const six = ['03', '04', '05', '06', '07', '09'].map((day) =>
      testEntry(run.id, `2026-11-${day}`, 'done'),
    );
    setup({ entries: six });
    renderApp('/');
    await todayList();
    const check = screen.getByRole('button', { name: 'Mark Morning run done' });
    await userEvent.click(check);

    const sheet = await screen.findByRole('dialog', { name: '7 votes' });
    expect(sheet).toHaveAccessibleDescription(
      'A week of showing up. Every action is a vote for the person you want to become.',
    );
    expect(sheet).toHaveTextContent('Morning run · I am a runner');
    expect(within(toasts()).getByText('🔥 2 · +1 vote for I am a runner')).toBeInTheDocument();
    expect(within(toasts()).getByRole('button', { name: 'Undo' })).toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole('button', { name: 'Keep going' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(check).toHaveFocus();
  });

  it('checking in the last habit of the day brings the “all done” card', async () => {
    setup({
      entries: [
        ...recent,
        testEntry(run.id, '2026-11-10', 'done'),
        testEntry(pushUps.id, '2026-11-10', 'done', { value: 20 }),
      ],
    });
    renderApp('/');
    await todayList();
    expect(screen.queryByText(/That’s a vote for who you’re becoming/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark No phone in bed clean' }));
    expect(screen.getByText('All 3 done today')).toBeInTheDocument();
    expect(screen.getByText(/That’s a vote for who you’re becoming/)).toBeInTheDocument();
  });
});

describe('Gestures (docs/08-mobile-app-experience.md §4.2, UX-5)', () => {
  /** A finger on the page, pulled straight down `distance` px from near the top. */
  function pullDown(distance: number) {
    const finger = (y: number) => ({ touches: [{ clientX: 180, clientY: y }] });
    const list = screen.getByRole('list', { name: 'Today’s habits' });
    fireEvent.touchStart(list, finger(120));
    for (let moved = 10; moved <= distance; moved += 10) {
      fireEvent.touchMove(list, finger(120 + moved));
    }
    fireEvent.touchEnd(list, { touches: [] });
  }

  it('pull to refresh sends what’s waiting, refetches what’s on screen, then says “Synced”', async () => {
    const { api } = setup();
    renderApp('/');
    await todayList();
    const fetched = api.callsTo('GET /sync/pull').length;

    pullDown(40); // not far enough: nothing happens
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByText('Synced', { selector: '.sr-only' })).not.toBeInTheDocument();
    expect(api.callsTo('GET /sync/pull')).toHaveLength(fetched);

    pullDown(160);
    expect(await screen.findByText('Synced', { selector: '.sr-only' })).toBeInTheDocument();
    // The next pull sends the previous pull's cursor: only the changes since come back.
    const pulls = api.callsTo('GET /sync/pull');
    expect(pulls.length).toBeGreaterThan(fetched);
    expect(pulls.at(-1)!.query.get('cursor')).not.toBeNull();
  });

  it('pull to refresh offline says what it shows instead', async () => {
    setup();
    renderApp('/');
    await todayList();
    setOnline(false);
    pullDown(160);
    expect(
      await screen.findByText('Offline: showing what’s on this device', { selector: '.sr-only' }),
    ).toBeInTheDocument();
  });

  it('holding a card opens its actions, as ⋯ does, without opening the habit', async () => {
    setup();
    renderApp('/');
    await todayList();
    const link = screen.getByRole('link', { name: 'Morning run' });
    await userEvent.pointer({ keys: '[TouchA>]', target: link, coords: { clientX: 180 } });
    const sheet = await screen.findByRole('dialog', { name: 'Morning run' });
    expect(within(sheet).getByRole('button', { name: /Did the 2-minute version/ })).toBeVisible();
    await userEvent.pointer({ keys: '[/TouchA]', target: link });
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  });

  it('a short touch is a tap: it opens the habit', async () => {
    setup();
    renderApp('/');
    await todayList();
    await userEvent.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('link', { name: 'Morning run' }),
      coords: { clientX: 180 },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Morning run' }),
    ).toBeInTheDocument();
  });
});

describe('Offline and the date', () => {
  it('checks in offline: shown at once, queued, and sent once back online', async () => {
    const { api, backend } = setup();
    renderApp('/');
    await todayList();

    setOnline(false);
    await userEvent.click(screen.getByRole('button', { name: 'Mark Morning run done' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark No phone in bed clean' }));
    expect(screen.getByRole('button', { name: 'Mark Morning run done' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      await screen.findByRole('status', { name: 'Sync status: Offline · 2 changes waiting' }),
    ).toBeInTheDocument();
    expect(api.callsTo('PUT /habits/:habitId/entries/:date')).toHaveLength(0);

    setOnline(true);
    expect(await screen.findByRole('status', { name: 'Sync status: Synced' })).toBeInTheDocument();
    expect(api.callsTo('PUT /habits/:habitId/entries/:date')).toHaveLength(2);
    expect(backend.state.entries.filter((e) => e.date === '2026-11-10')).toHaveLength(2);
  });

  it('rolls over to the new day when the app regains focus after midnight', async () => {
    setup();
    renderApp('/');
    await todayList();
    expect(screen.queryByRole('link', { name: 'Swim' })).not.toBeInTheDocument();

    // Wednesday: the Mon/Wed/Fri habit is due, and yesterday's check-ins are yesterday's.
    vi.setSystemTime(new Date(2026, 10, 11, 0, 5));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByRole('link', { name: 'Swim' })).toBeInTheDocument();
    expect(screen.getByText('0 of 4 done today')).toBeInTheDocument();
  });
});

describe('First launch (docs/04-ux-and-navigation.md Flow A)', () => {
  const settings = (onboardingDone: boolean) => ({
    'GET /me/settings': {
      body: {
        weekStartsOn: 1,
        reviewDay: 0,
        timezone: 'UTC',
        theme: 'system',
        onboardingDone,
        updatedAt: '2026-11-28T08:00:00.000Z',
      },
    },
  });

  it('a new account with no habit goes straight to designing the first one, once', async () => {
    const api = signedInApi({ ...trackerRoutes().routes, ...settings(false) });
    const { router } = renderApp('/');
    expect(await screen.findByText(/Let’s set up your first habit/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/habits/new');
    await waitFor(() =>
      expect(api.callsTo('PATCH /me/settings')[0]?.body).toMatchObject({ onboardingDone: true }),
    );
  });

  it('leaves an account that finished onboarding on Today, with an educational empty state', async () => {
    signedInApi({ ...trackerRoutes().routes, ...settings(true) });
    const { router } = renderApp('/');
    expect(await screen.findByText('No active habits yet.')).toBeInTheDocument();
    expect(screen.getByText(/1% better each day/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('doesn’t redirect an account that already has a habit', async () => {
    signedInApi({
      ...trackerRoutes({ identities: [runner], habits: [run], entries: [] }).routes,
      ...settings(false),
    });
    const { router } = renderApp('/');
    expect(await todayList()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
