import { compareLocalDates, isLocalDate } from '@habit/shared';
import { useParams, useSearchParams } from 'react-router';
import { useHabit } from '../../api/designer';
import { useHabitPlans } from '../../api/slip-ups';
import { FlowLayout } from '../../components/FlowLayout';
import { Notice } from '../../components/Notice';
import { formatDay } from '../../lib/format';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { useToday } from '../../lib/useToday';
import { habitSectionUrl } from '../designer/habit-sections';
import { LoadState } from '../designer/LoadState';
import { SlipUpFlow } from './SlipUpFlow';

/**
 * `/slip/:habitId?date=`: the slip-up flow on a page of its own (a link can open it), full
 * screen, with Back · Next above the keyboard.
 */
export function SlipUpPage() {
  const { habitId } = useParams();
  const [params] = useSearchParams();
  const navigate = useAppNavigate();
  const today = useToday();
  const habit = useHabit(habitId);
  const plans = useHabitPlans(habitId);
  const asked = params.get('date');
  // Today, or a past day: never a future one (§4, rule 1).
  const date = asked && isLocalDate(asked) && compareLocalDates(asked, today) <= 0 ? asked : today;

  // Back to the habit's Slip-ups, where the slip just logged is.
  const closeTo = habitId ? habitSectionUrl(habitId, 'slip-ups') : '/habits';

  if (!habit.data) {
    return (
      <FlowLayout title="What got in the way?" closeTo={closeTo}>
        {habit.isPending ? (
          <LoadState error={habit.error} onRetry={() => void habit.refetch()} />
        ) : (
          <Notice tone="info">This habit doesn’t exist, or belongs to another account.</Notice>
        )}
      </FlowLayout>
    );
  }

  const data = habit.data;
  return (
    <FlowLayout title="What got in the way?" closeTo={closeTo} sync>
      <p className="text-ink-muted">
        {data.name} · {date === today ? 'Today' : formatDay(date)}
      </p>
      {data.status === 'archived' ? (
        <Notice tone="info">This habit is archived. Restore it to log a slip-up.</Notice>
      ) : (
        <SlipUpFlow
          habit={data}
          date={date}
          today={today}
          plans={plans.data ?? []}
          headingLevel={2}
          onClose={() => void navigate(habitSectionUrl(data.id, 'slip-ups'))}
        />
      )}
    </FlowLayout>
  );
}
