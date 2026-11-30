import {
  type DayStatus,
  type Habit,
  type HabitOverview,
  HEADLINE_CONSISTENCY_DAYS,
  type LocalDate,
  type Weekday,
} from '@habit/shared';
import type { CSSProperties, ReactNode } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { Link } from '../../components/Link';
import { consistencyLabel, percentText, recentDaysLabel } from './habit-list';
import { cueText, scheduleSummary, stackText } from './habit-text';
import { useCardTransition } from './habit-transition';

const STATUS_LABELS = { paused: 'Paused', archived: 'Archived' } as const;

interface HabitListCardProps {
  habit: Habit;
  habits: readonly Habit[];
  weekStartsOn: Weekday;
  today: LocalDate;
  /** Its last 7 days, consistency and never-miss-twice state, once the check-ins are loaded. */
  overview?: HabitOverview;
  /** Held up to be moved (drag to reorder): it floats over the list. */
  lifted?: boolean;
  /** Buttons on the right (⋯, Resume, Restore). They sit above the card's link. */
  actions?: ReactNode;
}

/**
 * A habit in the Habits list (docs/04-ux-and-navigation.md §2.2, docs/08-mobile-app-experience.md
 * §4.4): its name, cue and schedule, its last 7 days as a mini heatmap in its colour, its
 * consistency (30 days, the headline of its page) and, when it needs it, never miss twice. The
 * whole card opens the habit: the name link stretches over it, and its buttons sit above.
 */
export function HabitListCard({
  habit,
  habits,
  weekStartsOn,
  today,
  overview,
  lifted = false,
  actions,
}: HabitListCardProps) {
  const cue = [cueText(habit), stackText(habit, habits)].filter(Boolean).join(' · ');
  const transition = useCardTransition(habit.id);
  const colors = HABIT_COLOR_CLASSES[habit.color];
  const nmt = habit.status === 'active' ? overview?.neverMissTwice.state : undefined;
  const rate = overview?.consistency.rate ?? null;

  return (
    <div
      style={transition.card}
      className={`relative flex gap-3 rounded-card border border-line bg-surface py-3 pr-3 pl-4 select-none [-webkit-touch-callout:none] [view-transition-class:habit-card] motion-safe:transition-shadow motion-safe:duration-(--duration-base) ${
        lifted ? 'z-10 shadow-overlay' : 'press-card'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2">
          {/* The whole card opens the habit: the link stretches over it. */}
          <Link
            to={`/habits/${habit.id}`}
            data-card-link
            draggable={false}
            className="flex min-w-0 items-center text-headline after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
          >
            {habit.icon ? (
              <span
                aria-hidden="true"
                className="mr-1.5 shrink-0 [view-transition-class:habit-icon]"
                style={transition.icon}
              >
                {habit.icon}{' '}
              </span>
            ) : (
              <span
                aria-hidden="true"
                className={`mr-2 size-2.5 shrink-0 rounded-full [view-transition-class:habit-icon] ${colors.swatch}`}
                style={transition.icon}
              />
            )}
            <span className="truncate [view-transition-class:habit-title]" style={transition.title}>
              {habit.name}
            </span>
          </Link>
          {habit.kind === 'break' && (
            <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">
              Break
            </span>
          )}
          {habit.status !== 'active' && (
            <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink-muted">
              {STATUS_LABELS[habit.status]}
            </span>
          )}
        </p>
        {cue && <p className="mt-0.5 truncate text-sm text-ink-muted">{cue}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {overview && (
            <MiniHeatmap
              habit={habit}
              days={overview.recent}
              today={today}
              style={{ '--cell': `var(--habit-${habit.color})` } as CSSProperties}
            />
          )}
          <p className="text-xs text-ink-muted">{scheduleSummary(habit, weekStartsOn)}</p>
          {nmt && nmt !== 'on-track' && (
            <p
              className={`flex items-center gap-1.5 text-xs font-semibold ${
                nmt === 'missed-twice' ? 'text-brand' : 'text-warn'
              }`}
            >
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${nmt === 'missed-twice' ? 'bg-brand' : 'bg-warn'}`}
              />
              {nmt === 'missed-twice' ? 'Restart small' : 'Never miss twice'}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end justify-between gap-1">
        {overview && (
          <p className="pt-0.5 pr-1 text-right leading-tight">
            <span aria-hidden="true" className="block text-headline tabular-nums">
              {percentText(rate)}
            </span>
            <span aria-hidden="true" className="block text-[0.65rem] text-ink-muted">
              {HEADLINE_CONSISTENCY_DAYS} days
            </span>
            <span className="sr-only">{consistencyLabel(rate, HEADLINE_CONSISTENCY_DAYS)}</span>
          </p>
        )}
        {/* Level with the heatmap's row, without making the card taller. */}
        {actions && <div className="relative z-10 -my-2 flex items-center gap-1">{actions}</div>}
      </div>
    </div>
  );
}

/*
 * The same fills as the habit page's heatmap (docs/04-ux-and-navigation.md §5: full = solid,
 * minimum = half, skipped = hatched, missed = outline), in the habit's colour (`--cell`).
 */
const CELL_STYLES: Record<DayStatus, string> = {
  done: 'border border-(--cell) bg-(--cell)',
  minimum:
    'border border-(--cell) bg-[linear-gradient(to_top,var(--cell)_50%,var(--color-surface)_50%)]',
  skipped:
    'border border-ink-muted bg-[repeating-linear-gradient(45deg,var(--color-ink-muted)_0_1px,transparent_1px_4px)]',
  missed: 'border-2 border-ink-muted bg-surface',
  unlogged: 'border border-dashed border-ink-muted bg-surface',
  open: 'border border-line bg-surface-muted',
  pending: 'border border-(--cell) bg-surface',
  // Not due: a small dot keeps the week's rhythm.
  'not-due': 'scale-[0.4] rounded-full bg-line',
  future: 'scale-[0.4] rounded-full bg-line',
};

/** The last 7 days, today on the right (outlined, as on the habit's page). One picture. */
function MiniHeatmap({
  habit,
  days,
  today,
  style,
}: {
  habit: Habit;
  days: HabitOverview['recent'];
  today: LocalDate;
  style: CSSProperties;
}) {
  return (
    <span
      role="img"
      aria-label={recentDaysLabel(habit.kind, days, today)}
      style={style}
      className="flex items-center gap-1"
    >
      {days.map(({ date, status }) => (
        <span
          key={date}
          className={`block size-3.5 rounded-[3px] ${CELL_STYLES[status]} ${
            date === today ? 'outline-1 outline-offset-1 outline-ink-muted' : ''
          }`}
        />
      ))}
    </span>
  );
}
