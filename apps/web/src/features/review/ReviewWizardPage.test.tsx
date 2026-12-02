import type { ReviewDecision, WeeklyReview } from '@habit/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit } from '../../test/mock-designer-api';
import { reviewRoutes, testReview } from '../../test/mock-review-api';
import { testEntry, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

/*
 * "How it felt" (WR-11) through the whole wizard: the answer reaches the saved draft, a resumed
 * draft shows it again, and a chore two weeks running turns the suggestion into a redesign.
 */

const WEEK = '2026-11-16';
const PREVIOUS_WEEK = '2026-11-09';

// The fixture habit is due Monday, Wednesday and Friday: two of three done is 67%, so "keep".
const habit = testHabit({ startDate: '2026-10-01' });
const entries = [
  testEntry(habit.id, '2026-11-16', 'done'),
  testEntry(habit.id, '2026-11-18', 'done'),
  testEntry(habit.id, '2026-11-20', 'missed'),
];

const decision = (overrides: Partial<ReviewDecision> = {}): ReviewDecision => ({
  habitId: habit.id,
  decision: 'keep',
  lawToFix: null,
  note: null,
  enjoyment: null,
  ...overrides,
});

function open(reviews: WeeklyReview[]) {
  const api = signedInApi({
    ...trackerRoutes({ identities: [], habits: [habit], entries }).routes,
    ...reviewRoutes({ reviews }),
  });
  renderApp(`/review/${WEEK}/edit`);
  return api;
}

/** Walks from the Scoreboard to "Habit by habit" and returns that card. */
async function goToHabitStep() {
  const next = () => userEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('heading', { level: 2, name: 'Scoreboard' });
  await next();
  await next();
  await next();
  await screen.findByRole('heading', { level: 2, name: 'Habit by habit' });
  return screen.getByRole('region', { name: habit.name });
}

describe('Weekly review wizard · how it felt', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 30, 9, 0));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('saves the answer with the draft when you move on', async () => {
    const api = open([]);
    const card = await goToHabitStep();
    await userEvent.click(within(card).getByRole('radio', { name: 'Enjoyable' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    const saved = api.callsTo('PUT /reviews/:weekStart').at(-1)?.body as {
      decisions: { habitId: string; enjoyment?: string }[];
    };
    expect(saved.decisions).toEqual([
      expect.objectContaining({ habitId: habit.id, enjoyment: 'enjoyable' }),
    ]);
  });

  it('shows the answer again when a draft is resumed', async () => {
    open([testReview(WEEK, { decisions: [decision({ enjoyment: 'ok' })] })]);
    const card = await goToHabitStep();
    expect(within(card).getByRole('radio', { name: 'OK' })).toBeChecked();
  });

  it('turns a chore two weeks running into a suggested redesign, one tap to accept', async () => {
    open([
      testReview(PREVIOUS_WEEK, {
        status: 'completed',
        completedAt: '2026-11-15T20:00:00.000Z',
        decisions: [decision({ enjoyment: 'chore' })],
      }),
    ]);
    const card = await goToHabitStep();
    expect(within(card).getByText('Suggested: Keep')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Use suggestion' })).not.toBeInTheDocument();

    await userEvent.click(within(card).getByRole('radio', { name: 'A chore' }));
    expect(within(card).getByText('Suggested: Redesign · Attractive')).toBeInTheDocument();
    expect(within(card).getByText(/chore two weeks running/)).toBeInTheDocument();
    // The decision is still the one that was pre-selected: nothing switched on its own.
    expect(within(card).getByRole('radio', { name: 'Keep' })).toBeChecked();

    await userEvent.click(within(card).getByRole('button', { name: 'Use suggestion' }));
    expect(within(card).getByRole('radio', { name: 'Redesign' })).toBeChecked();
    expect(within(card).getByRole('radio', { name: 'Attractive' })).toBeChecked();
    expect(within(card).getByRole('radio', { name: 'A chore' })).toBeChecked();
  });

  it('does not count last week’s answer while that review is only a draft', async () => {
    open([
      testReview(PREVIOUS_WEEK, { status: 'draft', decisions: [decision({ enjoyment: 'chore' })] }),
    ]);
    const card = await goToHabitStep();
    await userEvent.click(within(card).getByRole('radio', { name: 'A chore' }));
    expect(within(card).getByText('Suggested: Keep')).toBeInTheDocument();
  });

  it('lists the answer in the summary step', async () => {
    open([testReview(WEEK, { decisions: [decision({ enjoyment: 'chore' })] })]);
    await goToHabitStep();
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await next(); // Identity check
    await next(); // Lessons & focus, which needs a focus before it moves on
    await userEvent.type(await screen.findByLabelText('My one focus for next week'), 'Read more');
    await next();
    await screen.findByRole('heading', { level: 2, name: 'Summary & apply' });
    expect(screen.getByText('It felt: A chore')).toBeInTheDocument();
  });
});
