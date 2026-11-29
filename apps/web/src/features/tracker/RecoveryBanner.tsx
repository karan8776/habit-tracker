import type { Habit, LocalDate, NeverMissTwice } from '@habit/shared';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Notice } from '../../components/Notice';
import { recoveryText } from './feedback';

/**
 * Never miss twice (docs/modules/02-tracker.md §3.5). After one miss: an amber nudge with the
 * 2-minute version (or the recovery action saved with a slip-up) and "Do it". After two or more:
 * a calm "restart small" card, with ways to redesign the habit or add an if-then plan. "What got
 * in the way?" opens the slip-up flow for the missed day. Never red, never "failed".
 */
export function RecoveryBanner({
  habit,
  state,
  today,
  recoveryAction,
  onDoIt,
  onWhatGotInTheWay,
}: {
  habit: Habit;
  state: NeverMissTwice;
  today: LocalDate;
  /** The next step saved with a slip-up for the missed day. */
  recoveryAction?: string;
  onDoIt: () => void;
  /** Opens the slip-up flow. Left out once a slip-up was logged for the missed day. */
  onWhatGotInTheWay?: () => void;
}) {
  const { title, message } = recoveryText(habit, state, today, recoveryAction);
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
          {onWhatGotInTheWay && (
            <Button
              variant="secondary"
              onClick={onWhatGotInTheWay}
              aria-label={`What got in the way of ${habit.name}?`}
            >
              What got in the way?
            </Button>
          )}
          {twice && (
            <ButtonLink variant="secondary" to={`/habits/${habit.id}/edit`}>
              Redesign the habit
            </ButtonLink>
          )}
          {twice && (
            <ButtonLink variant="ghost" to={`/habits/${habit.id}#plans`}>
              Add an if-then plan
            </ButtonLink>
          )}
        </div>
      </Notice>
    </section>
  );
}
