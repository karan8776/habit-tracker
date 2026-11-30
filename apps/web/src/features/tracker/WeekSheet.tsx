import {
  addDays,
  compareLocalDates,
  type DayStatus,
  type Habit,
  type HabitEntry,
  isCompletion,
  type LocalDate,
  measureOn,
  startOfWeek,
  type Weekday,
} from '@habit/shared';
import { useId, useMemo } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Sheet } from '../../components/Sheet';
import { formatDay } from '../../lib/format';
import { valueText } from './feedback';
import { CELL_STYLES, cellColor, habitWeek, heatmapDayLabel, isEditableDay } from './heatmap';

interface WeekSheetProps {
  habit: Habit;
  entries: readonly HabitEntry[];
  /** The week's first day. */
  weekStart: LocalDate;
  today: LocalDate;
  weekStartsOn: Weekday;
  /** A day was tapped: open its editor (the ⋯ sheet), above this one. */
  onSelectDay: (date: LocalDate) => void;
  /** Show another week (the one before or after). */
  onShowWeek: (weekStart: LocalDate) => void;
  onClose: () => void;
}

/**
 * One week of a habit, opened from its heatmap (docs/08-mobile-app-experience.md §4.5): its seven
 * days as full-width rows (56 px, comfortably above the 44 px tap target a heatmap day can't
 * reach), each with its state in the heatmap's fill and in words. Tap a day to change it or log
 * one you forgot: its editor opens above, and this sheet shows the change when it closes. ‹ › move
 * to the week before or after, from the habit's first week to this one.
 */
export function WeekSheet({
  habit,
  entries,
  weekStart,
  today,
  weekStartsOn,
  onSelectDay,
  onShowWeek,
  onClose,
}: WeekSheetProps) {
  const week = useMemo(
    () => habitWeek(habit, entries, weekStart, today),
    [habit, entries, weekStart, today],
  );
  const first = startOfWeek(habit.startDate, weekStartsOn);
  const last = startOfWeek(today, weekStartsOn);
  const earlier = compareLocalDates(weekStart, first) > 0 ? addDays(weekStart, -7) : undefined;
  const later = compareLocalDates(weekStart, last) < 0 ? addDays(weekStart, 7) : undefined;
  const title =
    weekStart === last
      ? 'This week'
      : `Week of ${formatDay(weekStart, { day: 'numeric', month: 'long' })}`;
  const byDate = new Map(
    entries.filter((entry) => entry.habitId === habit.id).map((entry) => [entry.date, entry]),
  );

  return (
    <Sheet title={title} description={`${habit.name} · Tap a day to change it`} onClose={onClose}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <WeekButton direction="earlier" onClick={earlier ? () => onShowWeek(earlier) : undefined} />
        <p className="text-sm text-ink-muted">
          {formatDay(weekStart, { day: 'numeric', month: 'short' })} –{' '}
          {formatDay(addDays(weekStart, 6), { day: 'numeric', month: 'short' })}
        </p>
        <WeekButton direction="later" onClick={later ? () => onShowWeek(later) : undefined} />
      </div>

      <ul aria-label={`${habit.name}, ${title.toLowerCase()}`} style={cellColor(habit.color)}>
        {week.days.map(({ date, status }) => {
          const entry = byDate.get(date);
          return (
            <li key={date}>
              <DayRow
                habit={habit}
                date={date}
                status={status}
                entry={entry}
                today={today}
                onSelect={isEditableDay(status) ? () => onSelectDay(date) : undefined}
              />
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

function DayRow({
  habit,
  date,
  status,
  entry,
  today,
  onSelect,
}: {
  habit: Habit;
  date: LocalDate;
  status: DayStatus;
  entry: HabitEntry | undefined;
  today: LocalDate;
  onSelect?: () => void;
}) {
  const detailId = useId();
  const label = heatmapDayLabel(habit.kind, status);
  const shown = label.charAt(0).toUpperCase() + label.slice(1);
  const detail = [
    entry && isCompletion(entry.status) && entry.value !== null
      ? valueText(measureOn(habit, date), entry.value)
      : undefined,
    entry?.skipReason,
    entry?.note && `“${entry.note}”`,
  ]
    .filter(Boolean)
    .join(' · ');
  const isToday = date === today;

  const content = (
    <>
      <span className="w-12 shrink-0 text-left">
        <span className="block text-xs font-medium text-ink-muted uppercase">
          {formatDay(date, { weekday: 'short' })}
        </span>
        <span
          className={`block text-lg leading-tight font-semibold ${isToday ? 'text-brand' : ''}`}
        >
          {formatDay(date, { day: 'numeric' })}
        </span>
      </span>
      <span
        aria-hidden="true"
        // Not due: a small dot, as on a habit's card in the list.
        className={`block size-7 shrink-0 ${
          onSelect ? `rounded-md ${CELL_STYLES[status]}` : 'scale-[0.4] rounded-full bg-line'
        }`}
      />
      <span className="min-w-0 flex-1">
        <span className={`block font-medium ${onSelect ? '' : 'text-ink-muted'}`}>
          {isToday ? `Today · ${shown}` : shown}
        </span>
        {detail && (
          <span id={detailId} className="block truncate text-sm text-ink-muted">
            {detail}
          </span>
        )}
      </span>
      {onSelect && (
        <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
      )}
    </>
  );

  const row = 'flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-left';
  return onSelect ? (
    <button
      type="button"
      aria-label={`${formatDay(date)}: ${label}. Edit`}
      aria-describedby={detail ? detailId : undefined}
      aria-current={isToday ? 'date' : undefined}
      aria-haspopup="dialog"
      onClick={onSelect}
      className={`press ${row} hover:bg-surface-muted`}
    >
      {content}
    </button>
  ) : (
    <div
      aria-label={`${formatDay(date)}: ${label}`}
      aria-current={isToday ? 'date' : undefined}
      role="group"
      className={row}
    >
      {content}
    </div>
  );
}

function WeekButton({
  direction,
  onClick,
}: {
  direction: 'earlier' | 'later';
  onClick: (() => void) | undefined;
}) {
  const Chevron = direction === 'earlier' ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      aria-label={direction === 'earlier' ? 'Previous week' : 'Next week'}
      disabled={!onClick}
      onClick={onClick}
      className="press grid size-11 shrink-0 place-items-center rounded-full text-brand hover:bg-brand-soft disabled:text-ink-muted/40 disabled:hover:bg-transparent"
    >
      <Chevron className="size-5" />
    </button>
  );
}
