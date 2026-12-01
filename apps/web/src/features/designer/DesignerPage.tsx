import { parseDesignerPrefill, scorecardAnchors, type Weekday } from '@habit/shared';
import { useCallback, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useHabit, useHabits, useIdentities } from '../../api/designer';
import { useScorecard } from '../../api/scorecard';
import { useCurrentAccount } from '../../app/auth/auth-context';
import { FlowLayout } from '../../components/FlowLayout';
import { Link } from '../../components/Link';
import { Notice } from '../../components/Notice';
import { STEP_IDS, type StepId } from './designer-form';
import { DesignerWizard } from './DesignerWizard';
import { LoadState } from './LoadState';

const isStep = (value: string | null): value is StepId =>
  value !== null && (STEP_IDS as readonly string[]).includes(value);

/**
 * `/habits/new` and `/habits/:id/edit`: the Habit Designer (Module 1), a full-screen flow. ×
 * goes back to Habits (or the habit's page), asking first if there's a draft; the draft stays on
 * the device.
 */
export function DesignerPage() {
  const { id } = useParams();
  const [params, setSearchParams] = useSearchParams();
  const account = useCurrentAccount();
  const identities = useIdentities();
  const habits = useHabits();
  const habit = useHabit(id);
  // Offered as habit-stack anchors; the designer doesn't wait for it (or need it offline).
  const scorecard = useScorecard().data;
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const step = params.get('step');
  const prefill = useMemo(() => parseDesignerPrefill(params), [params]);
  // Once the wizard has applied or dropped the prefill, drop it from the URL: otherwise a
  // reload re-asks (or re-applies it) for a decision already made (Designer §10).
  const onPrefillConsumed = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const key of ['kind', 'name', 'anchor', 'cue']) next.delete(key);
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const closeTo = id ? `/habits/${id}` : '/habits';

  if (!identities.data || !habits.data) {
    return (
      <FlowLayout title={id ? 'Edit habit' : 'New habit'} closeTo={closeTo}>
        <LoadState
          error={identities.error ?? habits.error}
          onRetry={() => void Promise.all([identities.refetch(), habits.refetch()])}
        />
      </FlowLayout>
    );
  }

  if (id && !habit.data) {
    return (
      <FlowLayout title="Habit not found" closeTo="/habits">
        <Notice tone="info">
          This habit doesn’t exist, or belongs to another account.{' '}
          <Link to="/habits" className="press font-medium text-brand underline underline-offset-4">
            See your habits
          </Link>
        </Notice>
      </FlowLayout>
    );
  }

  if (habit.data?.status === 'archived') {
    return (
      <FlowLayout title={`Edit “${habit.data.name}”`} closeTo={closeTo}>
        <Notice tone="info">
          This habit is archived. Restore it from its page to change its design.
        </Notice>
      </FlowLayout>
    );
  }

  return (
    // The wizard is a FlowLayout of its own: its × asks before leaving a draft.
    <DesignerWizard
      // A different habit (or new vs edit) is a different wizard and draft.
      key={habit.data?.id ?? 'new'}
      title={habit.data ? `Edit “${habit.data.name}”` : 'New habit'}
      closeTo={closeTo}
      userId={account.id}
      identities={identities.data}
      habits={habits.data}
      weekStartsOn={weekStartsOn}
      habit={habit.data}
      initialIdentityId={params.get('identity') ?? undefined}
      initialStep={isStep(step) ? step : undefined}
      welcome={params.get('welcome') === '1'}
      scorecard={scorecard ? scorecardAnchors(scorecard) : []}
      prefill={id ? undefined : prefill}
      onPrefillConsumed={onPrefillConsumed}
    />
  );
}
