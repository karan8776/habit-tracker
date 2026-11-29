import { compareLocalDates, isLocalDate } from '@habit/shared';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useHabit } from '../../api/designer';
import { useHabitPlans } from '../../api/slip-ups';
import { Notice } from '../../components/Notice';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';
import { formatDay } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { SlipUpFlow } from './SlipUpFlow';

/** `/slip/:habitId?date=`: the slip-up flow on a page of its own (a link can open it). */
export function SlipUpPage() {
  const { habitId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const today = useToday();
  const habit = useHabit(habitId);
  const plans = useHabitPlans(habitId);
  const asked = params.get('date');
  // Today, or a past day: never a future one (§4, rule 1).
  const date = asked && isLocalDate(asked) && compareLocalDates(asked, today) <= 0 ? asked : today;

  const back = (
    <Link
      to={habitId ? `/habits/${habitId}` : '/habits'}
      className="press text-brand underline-offset-4 hover:underline"
    >
      ← {habit.data?.name ?? 'Habits'}
    </Link>
  );

  if (!habit.data) {
    return (
      <>
        <PageHeader title="What got in the way?" eyebrow={back} />
        {habit.isPending ? (
          <LoadState error={habit.error} onRetry={() => void habit.refetch()} />
        ) : (
          <Notice tone="info">This habit doesn’t exist, or belongs to another account.</Notice>
        )}
      </>
    );
  }

  const data = habit.data;
  return (
    <>
      <PageHeader title="What got in the way?" eyebrow={back} aside={<SyncStatus />}>
        <p>
          {data.name} · {date === today ? 'Today' : formatDay(date)}
        </p>
      </PageHeader>
      {data.status === 'archived' ? (
        <Notice tone="info">This habit is archived. Restore it to log a slip-up.</Notice>
      ) : (
        <div className="rounded-2xl border border-line bg-surface p-5 md:p-6">
          <SlipUpFlow
            habit={data}
            date={date}
            today={today}
            plans={plans.data ?? []}
            onClose={() => void navigate(`/habits/${data.id}`)}
          />
        </div>
      )}
    </>
  );
}
