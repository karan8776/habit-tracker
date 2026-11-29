import { type Weekday } from '@habit/shared';
import { Link, useParams, useSearchParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useHabit, useHabits, useIdentities } from '../../api/designer';
import { useCurrentAccount } from '../../app/auth/auth-context';
import { Notice } from '../../components/Notice';
import { PageHeader } from '../../components/PageHeader';
import { STEP_IDS, type StepId } from './designer-form';
import { DesignerWizard } from './DesignerWizard';
import { LoadState } from './LoadState';

const isStep = (value: string | null): value is StepId =>
  value !== null && (STEP_IDS as readonly string[]).includes(value);

/** `/habits/new` and `/habits/:id/edit`: the Habit Designer (Module 1). */
export function DesignerPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const account = useCurrentAccount();
  const identities = useIdentities();
  const habits = useHabits();
  const habit = useHabit(id);
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const step = params.get('step');

  const back = id ? `/habits/${id}` : '/habits';
  const header = (title: string) => (
    <PageHeader
      title={title}
      eyebrow={
        <Link to={back} className="press text-brand underline-offset-4 hover:underline">
          ← {id && habit.data ? habit.data.name : 'Habits'}
        </Link>
      }
    />
  );

  if (!identities.data || !habits.data) {
    return (
      <>
        {header(id ? 'Edit habit' : 'New habit')}
        <LoadState
          error={identities.error ?? habits.error}
          onRetry={() => void Promise.all([identities.refetch(), habits.refetch()])}
        />
      </>
    );
  }

  if (id && !habit.data) {
    return (
      <>
        {header('Habit not found')}
        <Notice tone="info">
          This habit doesn’t exist, or belongs to another account.{' '}
          <Link to="/habits" className="press font-medium text-brand underline underline-offset-4">
            See your habits
          </Link>
        </Notice>
      </>
    );
  }

  if (habit.data?.status === 'archived') {
    return (
      <>
        {header(`Edit “${habit.data.name}”`)}
        <Notice tone="info">
          This habit is archived. Restore it from its page to change its design.
        </Notice>
      </>
    );
  }

  return (
    <>
      {header(habit.data ? `Edit “${habit.data.name}”` : 'New habit')}
      <DesignerWizard
        // A different habit (or new vs edit) is a different wizard and draft.
        key={habit.data?.id ?? 'new'}
        userId={account.id}
        identities={identities.data}
        habits={habits.data}
        weekStartsOn={weekStartsOn}
        habit={habit.data}
        initialIdentityId={params.get('identity') ?? undefined}
        initialStep={isStep(step) ? step : undefined}
      />
    </>
  );
}
