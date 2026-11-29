import type { Habit, Weekday } from '@habit/shared';
import type { ReactNode } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { Link } from '../../components/Link';
import { cueText, scheduleSummary, stackText } from './habit-text';
import { useCardTitleTransition } from './habit-transition';

const STATUS_LABELS = { paused: 'Paused', archived: 'Archived' } as const;

interface HabitSummaryProps {
  habit: Habit;
  habits: readonly Habit[];
  weekStartsOn: Weekday;
  /** Buttons shown on the right (resume, restore, move…). */
  actions?: ReactNode;
}

/** One habit in a list: its name, cue and schedule. The name links to the habit's page. */
export function HabitSummary({ habit, habits, weekStartsOn, actions }: HabitSummaryProps) {
  const cue = [cueText(habit), stackText(habit, habits)].filter(Boolean).join(' · ');
  const titleTransition = useCardTitleTransition(habit.id);
  return (
    <div className="flex items-center gap-3 py-3">
      <span
        aria-hidden="true"
        className={`h-10 w-1 shrink-0 rounded-full ${HABIT_COLOR_CLASSES[habit.color].swatch}`}
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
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
          {habit.status !== 'active' && (
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink-muted">
              {STATUS_LABELS[habit.status]}
            </span>
          )}
        </p>
        {cue && <p className="truncate text-sm text-ink-muted">{cue}</p>}
        <p className="text-xs text-ink-muted">{scheduleSummary(habit, weekStartsOn)}</p>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}
