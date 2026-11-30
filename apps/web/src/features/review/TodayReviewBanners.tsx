import type { Habit, LocalDate, WeeklyReview, Weekday } from '@habit/shared';
import { ButtonLink } from '../../components/ButtonLink';
import { designerStepUrl } from '../slip-ups/planner-text';
import { latestRedesigns, unreviewedWeeks } from './review-text';

interface ReviewReadyBannerProps {
  reviews: readonly WeeklyReview[];
  today: LocalDate;
  weekStartsOn: Weekday;
  reviewDay: Weekday;
  /** Typically the earliest habit's start date, so the backlog can't predate the account. */
  since?: LocalDate;
}

/** WR-1: a reminder on the review day, offering the oldest unreviewed week (§5 rule 4). */
export function ReviewReadyBanner({
  reviews,
  today,
  weekStartsOn,
  reviewDay,
  since,
}: ReviewReadyBannerProps) {
  const due = unreviewedWeeks(reviews, today, weekStartsOn, reviewDay, since);
  const oldest = due[0];
  if (!oldest) return null;
  return (
    <section
      aria-label="Weekly review ready"
      className="flex items-center justify-between gap-3 rounded-card border border-brand/30 bg-brand-soft p-4"
    >
      <div>
        <p className="font-semibold">Weekly review ready</p>
        <p className="text-sm text-ink-muted">Ten minutes to look back and set one focus.</p>
      </div>
      <ButtonLink to={`/review/${oldest}`} className="shrink-0">
        Review
      </ButtonLink>
    </section>
  );
}

/**
 * §4: a habit the latest completed review flagged "redesign", with a link to the Designer at the
 * law it named. Reading the latest review fresh means the next one (whatever it decides) is what
 * replaces this — there's no flag on the habit to clear by hand.
 */
export function RedesignBanners({
  reviews,
  habits,
}: {
  reviews: readonly WeeklyReview[];
  habits: readonly Habit[];
}) {
  const flags = latestRedesigns(reviews, habits);
  if (flags.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {flags.map(({ habit, lawToFix }) => (
        <li key={habit.id}>
          <section
            aria-label={`${habit.name} needs a redesign`}
            className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface p-3"
          >
            <p className="min-w-0 truncate text-sm">
              <span className="font-medium">{habit.name}</span> could use a redesign.
            </p>
            <ButtonLink
              variant="secondary"
              to={designerStepUrl(habit.id, lawToFix)}
              className="shrink-0"
            >
              Open Designer
            </ButtonLink>
          </section>
        </li>
      ))}
    </ul>
  );
}
