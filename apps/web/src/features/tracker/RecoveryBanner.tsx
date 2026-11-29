import type { Habit, LocalDate, NeverMissTwice } from '@habit/shared';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Notice } from '../../components/Notice';
import { recoveryText } from './feedback';

/**
 * Never miss twice (docs/modules/02-tracker.md §3.5). After one miss: an amber nudge with the
 * 2-minute version and "Do it". After two or more: a calm "restart small" card, with a way to
 * redesign the habit. Never red, never "failed".
 */
export function RecoveryBanner({
  habit,
  state,
  today,
  onDoIt,
}: {
  habit: Habit;
  state: NeverMissTwice;
  today: LocalDate;
  onDoIt: () => void;
}) {
  const { title, message } = recoveryText(habit, state, today);
  const twice = state.state === 'missed-twice';
  return (
    <section aria-label={`${title}: ${habit.name}`}>
      <Notice tone={twice ? 'info' : 'warning'}>
        <p className="font-semibold">{title}</p>
        <p className="mt-1">{message}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {habit.kind === 'build' && (
            <Button onClick={onDoIt} aria-label={`Do the 2-minute version of ${habit.name}`}>
              Do it
            </Button>
          )}
          {twice && (
            <ButtonLink variant="secondary" to={`/habits/${habit.id}/edit`}>
              Redesign the habit
            </ButtonLink>
          )}
        </div>
      </Notice>
    </section>
  );
}
