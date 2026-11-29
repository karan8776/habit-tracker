import {
  addDays,
  type DayStatus,
  dayStatus,
  eachDayOfRange,
  type EntryFacts,
  type Habit,
  type LocalDate,
  startOfWeek,
  type Weekday,
  weekdayOf,
} from '@habit/shared';
import { formatDay } from '../../lib/format';
import { dayStatusLabel } from './status-text';

export const HEATMAP_WEEKS = 12;

/*
 * Each state differs in fill as well as colour (docs/04-ux-and-navigation.md §5): full = solid,
 * minimum = half, skipped = hatched, missed = outline. Every cell also has a text label.
 */
const CELL_STYLES: Record<DayStatus, string> = {
  done: 'bg-brand border border-brand',
  minimum:
    'border border-brand bg-[linear-gradient(to_top,var(--color-brand)_50%,var(--color-surface)_50%)]',
  skipped:
    'border border-ink-muted bg-[repeating-linear-gradient(45deg,var(--color-ink-muted)_0_1.5px,transparent_1.5px_5px)]',
  missed: 'border-2 border-ink-muted bg-surface',
  unlogged: 'border border-dashed border-ink-muted bg-surface',
  open: 'border border-line bg-surface-muted',
  pending: 'border-2 border-dashed border-brand bg-surface',
  'not-due': '',
  future: '',
};

const LEGEND: { status: DayStatus; label: string }[] = [
  { status: 'done', label: 'Full' },
  { status: 'minimum', label: '2-minute version' },
  { status: 'skipped', label: 'Skipped' },
  { status: 'missed', label: 'Missed' },
];

interface HeatmapProps {
  habit: Habit;
  entries: readonly EntryFacts[];
  today: LocalDate;
  weekStartsOn: Weekday;
  /** Tap a day to edit it; leave out to show the heatmap read-only (archived habits). */
  onSelectDay?: (date: LocalDate) => void;
}

/**
 * About 12 weeks of one habit (docs/modules/02-tracker.md §3.4): rows are weekdays, columns are
 * weeks, the current week on the right. Days that aren't due stay blank.
 */
export function Heatmap({ habit, entries, today, weekStartsOn, onSelectDay }: HeatmapProps) {
  const own = entries.filter((entry) => entry.habitId === habit.id);
  const first = addDays(startOfWeek(today, weekStartsOn), -7 * (HEATMAP_WEEKS - 1));
  const days = eachDayOfRange({ start: first, end: addDays(first, 7 * HEATMAP_WEEKS - 1) });
  const weekdays = days.slice(0, 7).map(weekdayOf);
  const label = (kind: Habit['kind'], status: DayStatus) =>
    status === 'done' && kind === 'build' ? 'full version' : dayStatusLabel(kind, status);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <div aria-hidden="true" className="grid grid-rows-7 gap-1 text-[0.65rem] text-ink-muted">
          {weekdays.map((weekday, row) => (
            <span key={weekday} className="flex h-5 items-center sm:h-6">
              {row % 2 === 0 ? formatDay(days[row]!, { weekday: 'short' }) : ''}
            </span>
          ))}
        </div>
        <ol
          aria-label={`${habit.name}, last ${HEATMAP_WEEKS} weeks`}
          className="grid grid-flow-col grid-rows-7 gap-1"
        >
          {days.map((date) => {
            const status = dayStatus(habit, own, date, today);
            const name = `${formatDay(date)}: ${label(habit.kind, status)}`;
            const blank = status === 'not-due' || status === 'future';
            const cell = `block size-5 rounded-sm sm:size-6 ${CELL_STYLES[status]} ${
              date === today ? 'outline-2 outline-offset-1 outline-ink' : ''
            }`;
            return (
              <li key={date} className="flex">
                {blank || !onSelectDay ? (
                  <span
                    className={cell}
                    {...(blank ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })}
                  />
                ) : (
                  <button
                    type="button"
                    aria-label={`${name}. Edit`}
                    onClick={() => onSelectDay(date)}
                    className={`press ${cell} hover:opacity-80`}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-muted">
        {LEGEND.map(({ status, label: text }) => (
          <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`block size-4 rounded-sm ${CELL_STYLES[status]}`} />
            {habit.kind === 'break' && status === 'done'
              ? 'Clean'
              : habit.kind === 'break' && status === 'missed'
                ? 'Slipped'
                : text}
          </li>
        ))}
      </ul>
    </div>
  );
}
