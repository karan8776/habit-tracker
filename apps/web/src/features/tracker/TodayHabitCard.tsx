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
import { ProgressRing } from '../../components/motion/ProgressRing';
import { haptic } from '../../lib/haptics';
import { cueText, stackText } from '../designer/habit-text';
import { useCardTitleTransition } from '../designer/habit-transition';
import { valueText } from './feedback';
import { STATUS_LABELS } from './status-text';

interface TodayHabitCardProps {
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

/**
 * One habit on Today (docs/08-mobile-app-experience.md §4.2): its name and cue (Law 1), the day's
 * status, the streak, and a 56 px check button within the thumb's reach. Done, the card is tinted
 * in the habit's colour. Tapping the card opens the habit's page; tapping a completed habit's
 * check again undoes it.
 */
export function TodayHabitCard({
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
}: TodayHabitCardProps) {
  const titleTransition = useCardTitleTransition(habit.id);
  const colors = HABIT_COLOR_CLASSES[habit.color];
  const completed = isCompletion(entry?.status);
  const measure = measureOn(habit, today);
  const target = measureTarget(measure);
  const cue = [cueText(habit), stackText(habit, habits)].filter(Boolean).join(' · ');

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
    <div
      className={`press-card relative flex items-center gap-3 rounded-card border py-3 pr-3 pl-4 ${
        completed ? `${colors.soft} ${colors.softBorder}` : 'border-line bg-surface'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2">
          {habit.icon ? (
            <span aria-hidden="true" className="shrink-0 text-lg leading-none">
              {habit.icon}
            </span>
          ) : (
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 rounded-full ${colors.swatch}`}
            />
          )}
          {/* The whole card opens the habit: the link stretches over it (its buttons sit above). */}
          <Link
            to={`/habits/${habit.id}`}
            data-card-link
            className="min-w-0 truncate text-headline after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
          >
            <span className="[view-transition-class:habit-title]" style={titleTransition}>
              {habit.name}
            </span>
          </Link>
        </p>
        {cue && <p className="mt-0.5 truncate text-sm text-ink-muted">{cue}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted empty:hidden">
          {habit.kind === 'break' && (
            <span className="rounded-full bg-surface-muted px-2 py-0.5">Break</span>
          )}
          {status && <span className="font-medium text-ink">{status}</span>}
          {week && <WeekDots week={week} dotClassName={colors.swatch} />}
          {!status && target !== undefined && <span>Target {valueText(measure, null)}</span>}
          {streak > 0 && (
            <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold text-ink">
              <span aria-hidden="true">🔥 {streak}</span>
              <span className="sr-only">
                {streak}-{streakUnit} streak
              </span>
            </span>
          )}
        </p>
        {entry?.note && <p className="mt-1 text-sm text-ink-muted">“{entry.note}”</p>}
        {askAboutYesterday && (
          <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-muted">Log yesterday?</span>
            <button
              type="button"
              aria-label={`${habit.name} yesterday: clean`}
              onClick={() => onLogYesterday('done')}
              className="press min-h-11 rounded-control border border-line bg-surface px-3 font-medium hover:bg-surface-muted"
            >
              Clean
            </button>
            <button
              type="button"
              aria-label={`${habit.name} yesterday: slipped`}
              onClick={() => onLogYesterday('missed')}
              className="press min-h-11 rounded-control border border-line bg-surface px-3 font-medium hover:bg-surface-muted"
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
        className="press relative z-10 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted"
      >
        <MoreIcon className="size-5" />
      </button>

      <CheckButton
        habit={habit}
        entry={entry}
        target={target}
        label={
          target !== undefined
            ? `Log ${habit.name}`
            : `Mark ${habit.name} ${habit.kind === 'break' ? 'clean' : 'done'}`
        }
        onCheck={onCheck}
      />
    </div>
  );
}

/**
 * The check button (56 px). Empty: a ring in the habit's colour. Done: filled. The 2-minute
 * version: half filled (a shape, not only a colour). A count or duration habit's ring fills with
 * the value logged. Skipped: dashed. Missed or slipped: muted.
 */
function CheckButton({
  habit,
  entry,
  target,
  label,
  onCheck,
}: {
  habit: Habit;
  entry: HabitEntry | undefined;
  target: number | undefined;
  label: string;
  onCheck: () => void;
}) {
  const [popped, setPopped] = useState(false);
  const colors = HABIT_COLOR_CLASSES[habit.color];
  const status = entry?.status;
  const completed = isCompletion(status);
  // The value ring shows how far a counted day got: nothing logged yet, or below the target.
  const valueRing = target !== undefined && (status === undefined || status === 'minimum');
  const fill = valueRing && entry?.value != null ? entry.value / target : 0;
  const halfFilled = status === 'minimum' && fill === 0;

  const look = {
    none: `${valueRing ? 'border-line' : colors.border} bg-surface text-transparent`,
    done: `${colors.border} ${colors.swatch} text-on-brand`,
    minimum: `${fill > 0 ? 'border-line' : colors.border} ${colors.soft} ${fill > 0 ? colors.text : 'text-on-brand'}`,
    skipped: 'border-dashed border-ink-muted bg-surface text-ink-muted',
    missed: 'border-ink-muted bg-surface-muted text-ink-muted',
  }[status ?? 'none'];

  return (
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
      className={`press-strong relative z-10 grid size-14 shrink-0 place-items-center rounded-full border-[3px] ${look} ${
        popped ? 'motion-safe:animate-pop' : ''
      }`}
    >
      {halfFilled && (
        <span
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-0 h-1/2 rounded-b-full ${colors.swatch}`}
        />
      )}
      {valueRing && (
        <span aria-hidden="true" className="absolute -inset-[3px]">
          <ProgressRing
            value={fill}
            size={56}
            thickness={3}
            className={colors.text}
            trackClassName={null}
          />
        </span>
      )}
      {status === 'skipped' ? (
        <span aria-hidden="true" className="relative text-xl font-bold">
          –
        </span>
      ) : (
        <CheckIcon className="relative size-6" strokeWidth={2.5} />
      )}
    </button>
  );
}

/** A `timesPerWeek` habit's week: a dot per time, filled for each completion ("●●○ this week"). */
function WeekDots({ week, dotClassName }: { week: WeekProgress; dotClassName: string }) {
  const dots = Math.max(week.target, week.completions);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="flex gap-1">
        {Array.from({ length: dots }, (_, index) => (
          <span
            key={index}
            className={`size-2 rounded-full ${index < week.completions ? dotClassName : 'bg-line'}`}
          />
        ))}
      </span>
      <span>
        <span className="sr-only">
          {week.completions} / {week.target}{' '}
        </span>
        this week
      </span>
    </span>
  );
}
