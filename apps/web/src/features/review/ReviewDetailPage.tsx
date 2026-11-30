import { isLocalDate, type Weekday, weekRange } from '@habit/shared';
import { useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useHabits, useIdentities } from '../../api/designer';
import { useReview } from '../../api/review';
import { useSlipUps } from '../../api/slip-ups';
import { useEntries } from '../../api/tracker';
import { ButtonLink } from '../../components/ButtonLink';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { formatDay } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { buildReviewPreview } from './preview';
import { ReviewSummary } from './ReviewSummary';
import { Scoreboard } from './Scoreboard';

const back = { to: '/review', label: 'Review' } as const;

function weekTitle(weekStart: string, weekStartsOn: Weekday): string {
  const { start, end } = weekRange(weekStart, weekStartsOn);
  return `${formatDay(start, { day: 'numeric', month: 'short' })} – ${formatDay(end, {
    day: 'numeric',
    month: 'short',
  })}`;
}

/**
 * `/review/:weekStart` (§7): a finished review's read-only summary, or — while it's still a draft
 * or hasn't been started — the live scoreboard with a button into the wizard (`/edit`).
 */
export function ReviewDetailPage() {
  const { weekStart } = useParams();
  const today = useToday();
  const review = useReview(weekStart);
  const habits = useHabits();
  const identities = useIdentities();
  const entries = useEntries();
  const slipUps = useSlipUps();
  const settings = useSettings();

  if (!weekStart || !isLocalDate(weekStart)) {
    return (
      <>
        <ScreenHeader title="Review" back={back} />
        <Notice tone="info">That week doesn’t exist.</Notice>
      </>
    );
  }

  const title = settings.data ? weekTitle(weekStart, settings.data.weekStartsOn) : 'Review';

  if (!habits.data || !identities.data || !entries.data || !slipUps.data || !settings.data) {
    return (
      <>
        <ScreenHeader title={title} back={back} />
        <LoadState
          error={
            habits.error ?? identities.error ?? entries.error ?? slipUps.error ?? settings.error
          }
          onRetry={() => {
            void habits.refetch();
            void identities.refetch();
            void entries.refetch();
            void slipUps.refetch();
            void settings.refetch();
          }}
        />
      </>
    );
  }

  if (review.data?.status === 'completed') {
    const completed = review.data;
    return (
      <>
        <ScreenHeader title={title} back={back}>
          <p>Completed {formatDay(completed.completedAt?.slice(0, 10) ?? weekStart)}.</p>
        </ScreenHeader>
        <ReviewSummary
          habitStats={completed.habitStats}
          identityVotes={completed.identityVotes}
          reflection={completed.reflection}
          decisions={completed.decisions}
          focusNextWeek={completed.focusNextWeek}
          weekRating={completed.weekRating}
          habits={habits.data}
        />
      </>
    );
  }

  const preview = buildReviewPreview(habits.data, entries.data, slipUps.data, weekStart, {
    today,
    weekStartsOn: settings.data.weekStartsOn,
  });

  return (
    <>
      <ScreenHeader title={title} back={back}>
        <p>{review.data ? 'A draft is waiting for you.' : 'Not started yet.'}</p>
      </ScreenHeader>
      <div className="flex flex-col gap-4">
        <Scoreboard preview={preview} habits={habits.data} identities={identities.data} />
        <ButtonLink to={`/review/${weekStart}/edit`}>
          {review.data ? 'Resume review' : 'Start review'}
        </ButtonLink>
      </div>
    </>
  );
}
