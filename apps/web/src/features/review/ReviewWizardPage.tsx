import { addDays, isLocalDate } from '@habit/shared';
import { useEffect } from 'react';
import { useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useHabits, useIdentities } from '../../api/designer';
import { useReview } from '../../api/review';
import { useSlipUps } from '../../api/slip-ups';
import { useEntries } from '../../api/tracker';
import { FlowLayout } from '../../components/FlowLayout';
import { Notice } from '../../components/Notice';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { ReviewWizard } from './ReviewWizard';

/** `/review/:weekStart/edit`: the wizard, full screen (the Designer and slip-up flow's pattern). */
export function ReviewWizardPage() {
  const { weekStart } = useParams();
  const navigate = useAppNavigate();
  const today = useToday();
  const review = useReview(weekStart);
  // Last week's completed review holds last week's "how it felt" (a Goldilocks input, WR-11).
  const previousReview = useReview(
    weekStart && isLocalDate(weekStart) ? addDays(weekStart, -7) : undefined,
  );
  const habits = useHabits();
  const identities = useIdentities();
  const entries = useEntries();
  const slipUps = useSlipUps();
  const settings = useSettings();

  const closeTo = weekStart ? `/review/${weekStart}` : '/review';

  // A completed review can't be re-opened in the wizard (it's immutable): back to its summary.
  const completed = review.data?.status === 'completed';
  useEffect(() => {
    if (completed) void navigate(closeTo, { replace: true });
  }, [completed, closeTo, navigate]);

  if (!weekStart || !isLocalDate(weekStart)) {
    return (
      <FlowLayout title="Weekly review" closeTo="/review">
        <Notice tone="info">That week doesn’t exist.</Notice>
      </FlowLayout>
    );
  }

  if (!habits.data || !identities.data || !entries.data || !slipUps.data || !settings.data) {
    return (
      <FlowLayout title="Weekly review" closeTo={closeTo}>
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
      </FlowLayout>
    );
  }

  if (completed)
    return (
      <FlowLayout title="Weekly review" closeTo={closeTo}>
        {null}
      </FlowLayout>
    );

  return (
    <FlowLayout title="Weekly review" closeTo={closeTo} sync>
      <ReviewWizard
        weekStart={weekStart}
        today={today}
        weekStartsOn={settings.data.weekStartsOn}
        habits={habits.data}
        identities={identities.data}
        entries={entries.data}
        slipUps={slipUps.data}
        existingReview={review.data}
        previousReview={previousReview.data}
        onComplete={() => void navigate(closeTo, { replace: true })}
      />
    </FlowLayout>
  );
}
