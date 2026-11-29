import { habitCardText, type Weekday } from '@habit/shared';
import { Link, useLocation, useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabit, useHabits, useIdentities } from '../../api/designer';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { ComingSoon } from '../../components/ComingSoon';
import { Notice } from '../../components/Notice';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';
import { HabitCard } from './HabitCard';
import { LoadState } from './LoadState';

const SAVED_MESSAGES: Record<string, string> = {
  created: 'Habit saved. It syncs to your other devices.',
  updated: 'Changes saved. Past days keep the schedule they had.',
  unchanged: 'Nothing changed.',
};

const STATUS_TEXT = {
  active: 'Active',
  paused: 'Paused: no days are due, so no misses build up',
  archived: 'Archived: hidden from Today, history kept',
} as const;

/** `/habits/:id`: the habit's design and status. Stats and the heatmap come in Phase 3. */
export function HabitDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const habit = useHabit(id);
  const habits = useHabits();
  const identities = useIdentities();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const actions = useDesignerActions();
  const saved = (location.state as { saved?: string } | null)?.saved;

  const back = (
    <Link to="/habits" className="text-brand underline-offset-4 hover:underline">
      ← Habits
    </Link>
  );

  if (!habits.data) {
    return (
      <>
        <PageHeader title="Habit" eyebrow={back} />
        <LoadState error={habits.error} onRetry={() => void habits.refetch()} />
      </>
    );
  }

  const data = habit.data;
  if (!data) {
    return (
      <>
        <PageHeader title="Habit not found" eyebrow={back} />
        <Notice tone="info">This habit doesn’t exist, or belongs to another account.</Notice>
      </>
    );
  }

  const identity = identities.data?.find((item) => item.id === data.identityId);
  const stackedAfter = habits.data.find(
    (h) => h.id === data.design.obvious.habitStack?.afterHabitId && h.status !== 'archived',
  );
  const card = habitCardText(data, {
    identityStatement: identity?.statement,
    stackedAfterName: stackedAfter?.name,
    weekStartsOn,
  });

  return (
    <>
      <PageHeader title={data.name} eyebrow={back} aside={<SyncStatus />}>
        <p>
          {data.kind === 'build' ? 'Habit to build' : 'Habit to break'}
          {data.kind === 'build' && ` · Level ${data.level}`} · {STATUS_TEXT[data.status]}
        </p>
        {identity && (
          <p className="mt-1 text-sm">
            Votes for{' '}
            <Link
              to={`/identities/${identity.id}`}
              className="font-medium text-brand underline-offset-4 hover:underline"
            >
              {identity.statement}
            </Link>
          </p>
        )}
      </PageHeader>

      <div className="space-y-6">
        {saved && SAVED_MESSAGES[saved] && <Notice tone="success">{SAVED_MESSAGES[saved]}</Notice>}

        <div className="flex flex-wrap gap-2">
          {data.status !== 'archived' && (
            <ButtonLink to={`/habits/${data.id}/edit`}>Edit design</ButtonLink>
          )}
          {data.status === 'active' && (
            <Button variant="secondary" onClick={() => actions.habitAction(data, 'pause')}>
              Pause
            </Button>
          )}
          {data.status === 'paused' && (
            <Button variant="secondary" onClick={() => actions.habitAction(data, 'resume')}>
              Resume
            </Button>
          )}
          {data.status === 'archived' ? (
            <Button onClick={() => actions.habitAction(data, 'restore')}>Restore</Button>
          ) : (
            <Button variant="ghost" onClick={() => actions.habitAction(data, 'archive')}>
              Archive
            </Button>
          )}
        </div>

        <HabitCard card={card} color={data.color} />

        <ComingSoon phase={3} title="Progress">
          <p>
            Streaks, consistency, recovery rate and a 12-week heatmap will show here, once you start
            checking in.
          </p>
        </ComingSoon>
      </div>
    </>
  );
}
