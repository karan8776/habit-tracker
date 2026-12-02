import type { WeeklyReview } from '@habit/shared';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import { RedesignBanners, ReviewReadyBanner } from './TodayReviewBanners';

/** `ButtonLink` needs a router; these components have nothing else to provide one. */
const renderInRouter = (element: ReactElement) => render(<MemoryRouter>{element}</MemoryRouter>);

function testReview(overrides: Partial<WeeklyReview> = {}): WeeklyReview {
  return {
    id: crypto.randomUUID(),
    weekStart: '2026-11-16',
    status: 'completed',
    habitStats: [],
    identityVotes: [],
    reflection: { wins: '', challenges: '', lessons: '', identity: '' },
    decisions: [],
    focusNextWeek: 'Rest more',
    weekRating: null,
    version: 1,
    createdAt: '2026-11-22T20:00:00.000Z',
    updatedAt: '2026-11-22T20:00:00.000Z',
    completedAt: '2026-11-22T20:00:00.000Z',
    ...overrides,
  };
}

describe('ReviewReadyBanner', () => {
  it('says nothing before a week is due', () => {
    const { container } = renderInRouter(
      <ReviewReadyBanner
        reviews={[]}
        today="2026-11-24"
        weekStartsOn={1}
        reviewDay={0}
        since="2026-11-23"
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('links to the oldest unreviewed week once one is due', () => {
    renderInRouter(
      <ReviewReadyBanner
        reviews={[]}
        today="2026-11-29"
        weekStartsOn={1}
        reviewDay={0}
        since="2026-11-23"
      />,
    );
    expect(screen.getByText('Weekly review ready')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/review/2026-11-23',
    );
  });
});

describe('RedesignBanners', () => {
  it('shows nothing without a completed review flagging one', () => {
    const { container } = renderInRouter(<RedesignBanners reviews={[]} habits={[testHabit()]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('links an active habit to the Designer at the law the review named', () => {
    const habit = testHabit();
    const review = testReview({
      decisions: [
        {
          habitId: habit.id,
          decision: 'redesign',
          lawToFix: 'attractive',
          note: null,
          enjoyment: null,
        },
      ],
    });
    renderInRouter(<RedesignBanners reviews={[review]} habits={[habit]} />);
    expect(screen.getByText(habit.name)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Designer' })).toHaveAttribute(
      'href',
      `/habits/${habit.id}/edit?step=attractive`,
    );
  });
});
