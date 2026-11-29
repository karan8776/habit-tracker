import {
  type Habit,
  type HabitEntry,
  isCompletion,
  type LocalDate,
  measureOn,
  measureTarget,
  type WeekProgress,
} from '@habit/shared';
import { useState } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { CheckIcon, MoreIcon } from '../../components/icons';
import { Link } from '../../components/Link';
import { haptic } from '../../lib/haptics';
import { cueText, stackText } from '../designer/habit-text';
import { useCardTitleTransition } from '../designer/habit-transition';
import { valueText } from './feedback';
import { STATUS_LABELS } from './status-text';

interface HabitRowProps {
  habit: Habit;
  habits: readonly Habit[];
  today: LocalDate;
  entry: HabitEntry | undefined;
  streak: number;
  streakUnit: 'day' | 'week';
  week?: WeekProgress;
  /** A break habit whose yesterday isn't logged: offer "clean / slipped" (§4, rule 5). */
  askAboutYesterday: boolean;
  onCheck: () => void;
  onMore: () => void;
  onLogYesterday: (status: 'done' | 'missed') => void;
}

const CHECK_STYLES = {
  none: 'border-line bg-surface text-transparent',
  done: 'border-brand bg-brand text-on-brand',
  // Half filled: the 2-minute version (shape, not only colour).
  minimum:
    'border-brand bg-[linear-gradient(to_top,var(--color-brand)_50%,transparent_50%)] text-on-brand',
  skipped: 'border-dashed border-ink-muted bg-surface text-ink-muted',
  missed: 'border-ink-muted bg-surface-muted text-ink-muted',
} as const;

/**
 * One habit on Today: the check-in button, the cue (Law 1), the day's status and the streak.
 * Tapping a completed habit again undoes it.
 */
export function HabitRow({
  habit,
  habits,
  today,
  entry,
  streak,
  streakUnit,
  week,
  askAboutYesterday,
  onCheck,
  onMore,
  onLogYesterday,
}: HabitRowProps) {
  const [popped, setPopped] = useState(false);
  const titleTransition = useCardTitleTransition(habit.id);
  const completed = isCompletion(entry?.status);
  const measure = measureOn(habit, today);
  const takesValue = measureTarget(measure) !== undefined;
  const cue = [cueText(habit), stackText(habit, habits)].filter(Boolean).join(' · ');
  const label = takesValue
    ? `Log ${habit.name}`
    : `Mark ${habit.name} ${habit.kind === 'break' ? 'clean' : 'done'}`;

  const status =
    entry &&
    [
      entry.status === 'minimum' && entry.value === null
        ? '2-minute version logged'
        : STATUS_LABELS[habit.kind][entry.status],
      isCompletion(entry.status) ? valueText(measure, entry.value) : undefined,
      entry.skipReason,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="flex items-start gap-3 py-3">
      <button
        type="button"
        aria-label={label}
        aria-pressed={completed}
        onClick={() => {
          haptic();
          setPopped(!completed);
          onCheck();
        }}
        onAnimationEnd={() => setPopped(false)}
        className={`press-strong mt-0.5 grid size-11 shrink-0 place-items-center rounded-full border-2 ${
          CHECK_STYLES[entry?.status ?? 'none']
        } ${popped ? 'motion-safe:animate-pop' : ''}`}
      >
        {entry?.status === 'skipped' ? (
          <span aria-hidden="true" className="text-lg font-bold">
            –
          </span>
        ) : (
          <CheckIcon className="size-5" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${HABIT_COLOR_CLASSES[habit.color].swatch}`}
          />
          <Link
            to={`/habits/${habit.id}`}
            className="press font-medium underline-offset-4 hover:underline"
          >
            {habit.icon && <span aria-hidden="true">{habit.icon} </span>}
            <span className="[view-transition-class:habit-title]" style={titleTransition}>
              {habit.name}
            </span>
          </Link>
          {habit.kind === 'break' && (
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">
              Break
            </span>
          )}
        </p>
        {cue && <p className="truncate text-sm text-ink-muted">{cue}</p>}
        <p className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
          {status && <span className="font-medium text-ink">{status}</span>}
          {week && (
            <span>
              {week.completions} / {week.target} this week
            </span>
          )}
          {!status && takesValue && <span>Target {valueText(measure, null)}</span>}
          {streak > 0 && (
            <span>
              <span aria-hidden="true">🔥 {streak}</span>
              <span className="sr-only">
                {streak}-{streakUnit} streak
              </span>
            </span>
          )}
        </p>
        {entry?.note && <p className="mt-1 text-sm text-ink-muted">“{entry.note}”</p>}
        {askAboutYesterday && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-muted">Log yesterday?</span>
            <button
              type="button"
              aria-label={`${habit.name} yesterday: clean`}
              onClick={() => onLogYesterday('done')}
              className="press min-h-11 rounded-lg border border-line px-3 font-medium hover:bg-surface-muted"
            >
              Clean
            </button>
            <button
              type="button"
              aria-label={`${habit.name} yesterday: slipped`}
              onClick={() => onLogYesterday('missed')}
              className="press min-h-11 rounded-lg border border-line px-3 font-medium hover:bg-surface-muted"
            >
              Slipped
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        aria-label={`More options for ${habit.name}`}
        onClick={onMore}
        className="press grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted"
      >
        <MoreIcon className="size-5" />
      </button>
    </div>
  );
}
