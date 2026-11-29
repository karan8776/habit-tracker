import type { Habit, LocalDate } from '@habit/shared';
import { useHabitPlans } from '../../api/slip-ups';
import { Sheet } from '../../components/Sheet';
import { formatDay } from '../../lib/format';
import { SlipUpFlow } from './SlipUpFlow';

/** The slip-up flow as a bottom sheet (Today, the habit's page). */
export function SlipUpSheet({
  habit,
  date,
  today,
  onClose,
}: {
  habit: Habit;
  date: LocalDate;
  today: LocalDate;
  onClose: () => void;
}) {
  const plans = useHabitPlans(habit.id).data ?? [];
  const when = date === today ? 'Today' : formatDay(date);
  return (
    <Sheet title="What got in the way?" description={`${habit.name} · ${when}`} onClose={onClose}>
      <SlipUpFlow habit={habit} date={date} today={today} plans={plans} onClose={onClose} />
    </Sheet>
  );
}
