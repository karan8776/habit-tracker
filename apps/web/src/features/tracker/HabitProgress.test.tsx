import type { Habit, HabitEntry } from '@habit/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import { testEntry, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

/*
 * The habit page's stats and heatmap (docs/modules/02-tracker.md §3.4 and §7), against the
 * hand-calculated fixture of the shared stats tests. Today is Sunday 15 November 2026.
 *   2 d · 3 d · 4 m · 5 d · 6 – · 7 s · 8 d · 9 d · 10 d · 11 x · 12 – · 13 d · 14 m · 15 (today)
 */
const runner = testIdentity();
const daily = { type: 'daily' } as const;
const run: Habit = testHabit({
  identityId: runner.id,
  schedule: daily,
  scheduleHistory: [{ from: '2026-11-02', schedule: daily }],
  measure: { type: 'check' },
  levelHistory: [{ date: '2026-11-02', level: 1, measure: { type: 'check' } }],
  startDate: '2026-11-02',
});
const LOG = 'ddmd.sdddx.dm';
const CODES = { d: 'done', m: 'minimum', s: 'skipped', x: 'missed' } as const;
const fixture: HabitEntry[] = [...LOG].flatMap((code, index) => {
  const status = CODES[code as keyof typeof CODES];
  const day = String(2 + index).padStart(2, '0');
  return status ? [testEntry(run.id, `2026-11-${day}`, status)] : [];
});

function setup(habit: Habit = run, entries: HabitEntry[] = fixture) {
  const backend = trackerRoutes({ identities: [runner], habits: [habit], entries });
  return { backend, api: signedInApi(backend.routes) };
}

const stat = async (label: string) => {
  const term = await screen.findByText(label, { selector: 'dt' });
  return term.parentElement!;
};
const week = (start: string) => screen.getByRole('button', { name: `Edit the week of ${start}` });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 15, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Habit page: stats', () => {
  it('match the hand-calculated fixture', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    expect(await stat('Consistency, 30 days')).toHaveTextContent(
      /75%7 full · 2 minimum7 days 67% · All time 75%/,
    );
    expect(await stat('Recovery rate')).toHaveTextContent(
      '67%2 of 3 misses followed by a completion',
    );
    expect(await stat('Votes')).toHaveTextContent('9for I am a runner');
    expect(await stat('Current streak')).toHaveTextContent('2 days');
    expect(await stat('Best streak')).toHaveTextContent('4 days');
  });

  it('a new habit shows the Plateau of Latent Potential, not zeros to worry about', async () => {
    setup(run, []);
    renderApp(`/habits/${run.id}`);
    expect(await screen.findByText(/Plateau of Latent Potential/)).toBeInTheDocument();
  });
});

describe('Habit page: heatmap', () => {
  it('shows every state with a text label, and blanks for days not due', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    const map = await screen.findByRole('list', { name: 'Morning run, last 12 weeks' });
    expect(within(map).getByRole('img', { name: /November 3: full version/ })).toBeInTheDocument();
    expect(
      within(map).getByRole('img', { name: /November 4: 2-minute version/ }),
    ).toBeInTheDocument();
    expect(within(map).getByRole('img', { name: /November 7: skipped/ })).toBeInTheDocument();
    expect(within(map).getByRole('img', { name: /November 11: missed/ })).toBeInTheDocument();
    expect(
      within(map).getByRole('img', { name: /November 15: not logged yet/ }),
    ).toBeInTheDocument();
    // Before the start and after today: blank.
    expect(within(map).queryByRole('img', { name: /November 1:/ })).not.toBeInTheDocument();
    expect(within(map).queryByRole('img', { name: /November 16:/ })).not.toBeInTheDocument();
    expect(within(map).getAllByRole('listitem')).toHaveLength(12 * 7);
    // A whole week is the tap target: only weeks with a day to edit (the habit began Nov 2).
    expect(
      screen
        .getAllByRole('button', { name: /^Edit the week of/ })
        .map((button) => button.ariaLabel),
    ).toEqual(['Edit the week of November 2', 'Edit the week of November 9']);
    expect(
      within(screen.getByRole('list', { name: 'Legend' })).getAllByRole('listitem'),
    ).toHaveLength(4);
  });

  it('tap a week, then a past day, to edit or back-fill it, and the stats recompute', async () => {
    const { api } = setup();
    renderApp(`/habits/${run.id}`);
    await screen.findByRole('list', { name: 'Morning run, last 12 weeks' });

    await userEvent.click(week('November 2'));
    const days = screen.getByRole('dialog', { name: 'Week of November 2' });
    await userEvent.click(within(days).getByRole('button', { name: /November 6: missed/ }));
    const sheet = screen.getByRole('dialog', { name: 'Morning run' });
    expect(sheet).toHaveTextContent(/Friday, November 6/);
    await userEvent.click(within(sheet).getByRole('button', { name: /^Done/ }));

    // The week stays open, with the change; the heatmap shows it too.
    expect(within(days).getByRole('button', { name: /November 6: full version/ })).toHaveFocus();
    expect(screen.getByRole('img', { name: /November 6: full version/ })).toBeInTheDocument();
    expect(await stat('Consistency, 30 days')).toHaveTextContent(/83%8 full/);
    expect(await stat('Recovery rate')).toHaveTextContent('50%1 of 2 misses');
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]).toMatchObject({
        path: `/habits/${run.id}/entries/2026-11-06`,
        body: { status: 'done' },
      }),
    );
  });

  it('an archived habit’s heatmap is read-only', async () => {
    setup({ ...run, status: 'archived', pausePeriods: [{ from: '2026-11-14' }] });
    renderApp(`/habits/${run.id}`);
    const map = await screen.findByRole('list', { name: 'Morning run, last 12 weeks' });
    expect(within(map).queryAllByRole('button')).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Edit the week of/ })).not.toBeInTheDocument();
    expect(within(map).getByRole('img', { name: /November 3: full version/ })).toBeInTheDocument();
    expect(screen.getByText('Restore the habit to edit its days.')).toBeInTheDocument();
  });
});
