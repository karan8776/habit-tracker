import { type Weekday, weekRange } from '@habit/shared';
import { useSettings } from '../../api/account';
import { useHabits } from '../../api/designer';
import { useReviews } from '../../api/review';
import { earliestStart } from '../../api/tracker';
import { ButtonLink } from '../../components/ButtonLink';
import { EmptyState } from '../../components/EmptyState';
import { SproutArt } from '../../components/illustrations';
import { ONE_PERCENT_BETTER, PLATEAU_OF_LATENT_POTENTIAL } from '../../lib/educational-copy';
import { formatDay } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { unreviewedWeeks } from './review-text';

/** "24–30 Nov" for the week. */
function weekLabel(weekStart: string, weekStartsOn: Weekday): string {
  const { start, end } = weekRange(weekStart, weekStartsOn);
  return `${formatDay(start, { day: 'numeric', month: 'short' })} – ${formatDay(end, {
    day: 'numeric',
    month: 'short',
  })}`;
}

/**
 * The review tab's home (§7): this week's CTA (start, resume, or see the finished review),
 * unreviewed weeks to catch up on, and the history of completed reviews.
 */
export function ReviewHome() {
  const today = useToday();
  const reviews = useReviews();
  const habits = useHabits();
  const settings = useSettings();

  if (!reviews.data || !habits.data || !settings.data) {
    return (
      <LoadState
        error={reviews.error ?? habits.error ?? settings.error}
        onRetry={() => {
          void reviews.refetch();
          void habits.refetch();
          void settings.refetch();
        }}
      />
    );
  }

  const weekStartsOn = settings.data.weekStartsOn;
  const currentWeekStart = weekRange(today, weekStartsOn).start;
  const due = unreviewedWeeks(
    reviews.data,
    today,
    weekStartsOn,
    settings.data.reviewDay,
    earliestStart(habits.data),
  );
  const catchUp = due.filter((week) => week !== currentWeekStart);
  const current = reviews.data.find((review) => review.weekStart === currentWeekStart);
  const completed = reviews.data
    .filter((review) => review.status === 'completed')
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : a.weekStart > b.weekStart ? -1 : 0));

  if (habits.data.filter((habit) => habit.status !== 'archived').length === 0) {
    return (
      <EmptyState art={<SproutArt />} title="Nothing to review yet.">
        <p>Design a habit first: the weekly review needs something to look back on.</p>
        <p className="mt-2">{ONE_PERCENT_BETTER}</p>
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-card border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">{weekLabel(currentWeekStart, weekStartsOn)}</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {current?.status === 'completed'
            ? 'This week’s review is done.'
            : current
              ? 'A draft is waiting for you.'
              : due.includes(currentWeekStart)
                ? 'Ready for your weekly review.'
                : 'Not quite review day yet — come back once the week is further along.'}
        </p>
        <ButtonLink to={`/review/${currentWeekStart}`} className="mt-4">
          {current?.status === 'completed'
            ? 'See this week’s review'
            : current
              ? 'Resume this week’s review'
              : 'Start this week’s review'}
        </ButtonLink>
      </section>

      {catchUp.length > 0 && (
        <section
          aria-label="Catch up"
          className="rounded-card border border-warn/40 bg-surface p-5"
        >
          <h2 className="text-sm font-semibold text-warn">
            {catchUp.length} earlier week{catchUp.length === 1 ? '' : 's'} still unreviewed
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {catchUp.map((week) => (
              <li key={week}>
                <ButtonLink variant="secondary" to={`/review/${week}`}>
                  {weekLabel(week, weekStartsOn)}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Past reviews">
        <h2 className="mb-2 text-sm font-semibold text-ink-muted">Past reviews</h2>
        {completed.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Your finished reviews will show up here. {PLATEAU_OF_LATENT_POTENTIAL}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {completed.map((review) => (
              <li key={review.id}>
                <ButtonLink
                  variant="secondary"
                  to={`/review/${review.weekStart}`}
                  className="w-full"
                >
                  {weekLabel(review.weekStart, weekStartsOn)}
                  {review.weekRating != null && ` · ${'★'.repeat(review.weekRating)}`}
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
