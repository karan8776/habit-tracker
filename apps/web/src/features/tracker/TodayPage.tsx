import type { Weekday } from '@habit/shared';
import { useSettings } from '../../api/account';
import { useHabits } from '../../api/designer';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { ComingSoon } from '../../components/ComingSoon';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';
import { HabitSummary } from '../designer/HabitSummary';

const formatToday = () =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(),
  );

/**
 * Today. Phase 2 lists the active habits with their cues (paused and archived ones never show);
 * Phase 3 turns this into the daily check-in.
 */
export function TodayPage() {
  const habits = useHabits();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const active = habits.data?.filter((habit) => habit.status === 'active') ?? [];

  return (
    <>
      <PageHeader title="Today" eyebrow={formatToday()} aside={<SyncStatus />}>
        <blockquote className="italic">
          “Every action you take is a vote for the type of person you wish to become.”
        </blockquote>
      </PageHeader>

      <div className="space-y-6">
        {habits.data && (
          <Card
            title="Your habits"
            description="Each one with its cue: when, where and after what."
          >
            {active.length === 0 ? (
              <div className="flex flex-col items-start gap-3 text-sm text-ink-muted">
                <p>No active habits yet. Start small: one habit, designed on purpose.</p>
                <ButtonLink to="/habits/new">Design a habit</ButtonLink>
              </div>
            ) : (
              <ul aria-label="Active habits" className="divide-y divide-line">
                {active.map((habit) => (
                  <li key={habit.id}>
                    <HabitSummary habit={habit} habits={habits.data} weekStartsOn={weekStartsOn} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        <ComingSoon phase={3} title="Check-ins">
          <p>
            One tap to check in. Log the <strong>2-minute version</strong> on hard days. Missed one?
            You will see a gentle <strong>never miss twice</strong> reminder the next day.
          </p>
        </ComingSoon>
      </div>
    </>
  );
}
