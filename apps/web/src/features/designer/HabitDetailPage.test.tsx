import type { Habit, HabitEntry } from '@habit/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import { testEntry, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

/*
 * Habit detail as built in UX-7 (docs/08-mobile-app-experience.md §4.5): the hero, the sections
 * as tabs (with their hashes), and the week sheet. Today is Sunday 15 November 2026; weeks start
 * on Monday. The habit started on Wednesday 4 November, every day.
 */
const runner = testIdentity();
const daily = { type: 'daily' } as const;
const run: Habit = testHabit({
  identityId: runner.id,
  schedule: daily,
  scheduleHistory: [{ from: '2026-11-04', schedule: daily }],
  measure: { type: 'check' },
  levelHistory: [{ date: '2026-11-04', level: 1, measure: { type: 'check' } }],
  startDate: '2026-11-04',
});
const entries: HabitEntry[] = [
  testEntry(run.id, '2026-11-04', 'done'),
  testEntry(run.id, '2026-11-05', 'minimum', { note: 'Only the shoes' }),
  testEntry(run.id, '2026-11-09', 'done'),
  testEntry(run.id, '2026-11-10', 'skipped', { skipReason: 'Sick' }),
];

function setup(habit: Habit = run) {
  const backend = trackerRoutes({ identities: [runner], habits: [habit], entries });
  return { backend, api: signedInApi(backend.routes) };
}

const tab = (name: string) => screen.getByRole('tab', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 15, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Habit detail: hero', () => {
  it('shows the name, the identity it votes for, and what kind of habit it is', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Morning run' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'I am a runner' })).toHaveAttribute(
      'href',
      `/identities/${runner.id}`,
    );
    expect(screen.getByText('Habit to build · Level 1 · Active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More options for Morning run' })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    );
  });
});

describe('Habit detail: sections', () => {
  it('are tabs: Progress first, each section in a panel labelled by its tab', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    const tabs = await screen.findByRole('tablist', { name: 'Sections' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((item) => item.textContent),
    ).toEqual(['Progress', 'Design', 'Plans', 'Slip-ups']);
    expect(tab('Progress')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Progress' })).toContainElement(
      await screen.findByRole('list', { name: 'Morning run, last 12 weeks' }),
    );

    await userEvent.click(tab('Slip-ups'));
    expect(tab('Slip-ups')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Progress')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel', { name: 'Slip-ups' })).toContainElement(
      screen.getByRole('region', { name: 'Slip-ups' }),
    );
    expect(screen.queryByRole('list', { name: /last 12 weeks/ })).not.toBeInTheDocument();
  });

  it('the arrow keys, Home and End move between them; the URL’s hash follows', async () => {
    setup();
    const { router } = renderApp(`/habits/${run.id}`);
    await screen.findByRole('tablist', { name: 'Sections' });
    // Only the chosen tab is a Tab stop.
    expect(tab('Progress')).toHaveAttribute('tabindex', '0');
    expect(tab('Design')).toHaveAttribute('tabindex', '-1');

    tab('Progress').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Design')).toHaveFocus();
    expect(tab('Design')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(router.state.location.hash).toBe('#design'));
    expect(screen.getByRole('region', { name: '🏃 Morning run' })).toBeInTheDocument();

    await userEvent.keyboard('{End}');
    expect(tab('Slip-ups')).toHaveFocus();
    await waitFor(() => expect(router.state.location.hash).toBe('#slip-ups'));
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Progress')).toHaveFocus();
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('Slip-ups')).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(tab('Progress')).toHaveAttribute('aria-selected', 'true');

    // Switching replaces the history entry: back leaves the page, not the section.
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.pathname).toBe(`/habits/${run.id}`);
  });

  it('a link to a section opens it, also on the page already', async () => {
    setup();
    const { router } = renderApp(`/habits/${run.id}#plans`);
    expect(await screen.findByRole('region', { name: 'If-then plans' })).toBeInTheDocument();
    expect(tab('Plans')).toHaveAttribute('aria-selected', 'true');

    await act(() => router.navigate(`/habits/${run.id}#design`));
    expect(tab('Design')).toHaveAttribute('aria-selected', 'true');
    // An unknown hash is Progress.
    await act(() => router.navigate(`/habits/${run.id}#nothing`));
    expect(tab('Progress')).toHaveAttribute('aria-selected', 'true');
  });

  it('the slip-up page goes back to the habit’s Slip-ups', async () => {
    setup();
    renderApp(`/slip/${run.id}`);
    expect(await screen.findByRole('link', { name: 'Close' })).toHaveAttribute(
      'href',
      `/habits/${run.id}#slip-ups`,
    );
  });
});

describe('Habit detail: the week sheet', () => {
  it('lists a week’s days as full rows: the ones to edit are buttons, with what was logged', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit the week of November 2' }),
    );
    const sheet = screen.getByRole('dialog', { name: 'Week of November 2' });
    expect(sheet).toHaveAccessibleDescription('Morning run · Tap a day to change it');
    // Before the habit began (Monday, Tuesday): shown, but nothing to edit.
    expect(within(sheet).getByRole('group', { name: /November 2: not due/ })).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /November 3:/ })).not.toBeInTheDocument();
    expect(
      within(sheet).getByRole('button', { name: 'Wednesday, November 4: full version. Edit' }),
    ).toBeInTheDocument();
    expect(
      within(sheet).getByRole('button', { name: /November 5: 2-minute version/ }),
    ).toHaveAccessibleDescription('“Only the shoes”');
    expect(within(sheet).getByRole('button', { name: /November 6: missed/ })).toBeInTheDocument();
    // The habit's first week: nothing before it.
    expect(within(sheet).getByRole('button', { name: 'Previous week' })).toBeDisabled();
  });

  it('moves to the next week, up to this one', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit the week of November 2' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
    const sheet = screen.getByRole('dialog', { name: 'This week' });
    expect(
      within(sheet).getByRole('button', { name: /November 10: skipped/ }),
    ).toHaveAccessibleDescription('Sick');
    const today = within(sheet).getByRole('button', { name: /November 15: not logged yet/ });
    expect(today).toHaveAttribute('aria-current', 'date');
    expect(within(sheet).getByRole('button', { name: 'Next week' })).toBeDisabled();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Previous week' }));
    expect(screen.getByRole('dialog', { name: 'Week of November 2' })).toBeInTheDocument();
  });

  it('a day’s editor opens above it; Escape closes only the editor', async () => {
    const { api } = setup();
    renderApp(`/habits/${run.id}`);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit the week of November 9' }),
    );
    const sheet = screen.getByRole('dialog', { name: 'This week' });
    await userEvent.click(within(sheet).getByRole('button', { name: /November 11: missed/ }));
    expect(screen.getByRole('dialog', { name: 'Morning run' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Morning run' })).not.toBeInTheDocument();
    expect(sheet).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: /November 11: missed/ })).toHaveFocus();

    // Back-fill it as the 2-minute version.
    await userEvent.click(within(sheet).getByRole('button', { name: /November 11: missed/ }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Morning run' })).getByRole('button', {
        name: /^Did the 2-minute version/,
      }),
    );
    expect(
      within(sheet).getByRole('button', { name: /November 11: 2-minute version/ }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/entries/:date')[0]).toMatchObject({
        path: `/habits/${run.id}/entries/2026-11-11`,
        body: { status: 'minimum' },
      }),
    );

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit the week of November 9' })).toHaveFocus();
  });
});

describe('Identity page', () => {
  it('the hero counts its votes and habits', async () => {
    setup();
    renderApp(`/identities/${runner.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: runner.statement }),
    ).toBeInTheDocument();
    // 4 Nov, 5 Nov (2-minute) and 9 Nov: every completion is a vote.
    expect(await screen.findByText('3 votes · 1 habit')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Design a habit for it' })).toHaveAttribute(
      'href',
      `/habits/new?identity=${runner.id}`,
    );
  });
});
