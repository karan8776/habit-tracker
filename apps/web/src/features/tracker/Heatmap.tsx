import type { DayStatus, EntryFacts, Habit, LocalDate, Weekday } from '@habit/shared';
import { type CSSProperties, useMemo } from 'react';
import { formatDay } from '../../lib/format';
import {
  CELL_STYLES,
  cellColor,
  HEATMAP_WEEKS,
  heatmapDayLabel,
  heatmapWeeks,
  isEditableDay,
} from './heatmap';

const LEGEND: { status: DayStatus; label: string }[] = [
  { status: 'done', label: 'Full' },
  { status: 'minimum', label: '2-minute version' },
  { status: 'skipped', label: 'Skipped' },
  { status: 'missed', label: 'Missed' },
];

/** On first view the days come in week after week, top to bottom: about a third of a second. */
const WEEK_STAGGER_MS = 25;
const DAY_STAGGER_MS = 8;

interface HeatmapProps {
  habit: Habit;
  entries: readonly EntryFacts[];
  today: LocalDate;
  weekStartsOn: Weekday;
  /** Tap a week to open it (its days, to edit); leave out to show it read-only (archived). */
  onSelectWeek?: (weekStart: LocalDate) => void;
  /** The days come in one week after another (the habit page's first view). */
  appear?: boolean;
}

/**
 * About 12 weeks of one habit (docs/modules/02-tracker.md §3.4): rows are weekdays, columns are
 * weeks, the current week on the right. Days that aren't due stay blank. Each day is labelled
 * for screen readers; a whole week (a column) is the tap target, and opens the week's days in a
 * sheet with full-size rows (docs/08-mobile-app-experience.md §4.5): a single day is only 20–24 px.
 */
export function Heatmap({
  habit,
  entries,
  today,
  weekStartsOn,
  onSelectWeek,
  appear = false,
}: HeatmapProps) {
  const weeks = useMemo(
    () => heatmapWeeks(habit, entries, { today, weekStartsOn, weeks: HEATMAP_WEEKS }),
    [habit, entries, today, weekStartsOn],
  );
  const firstWeek = weeks[0]?.days ?? [];

  return (
    <div className="flex flex-col gap-4" style={cellColor(habit.color)}>
      <div className="flex gap-2">
        <div aria-hidden="true" className="grid grid-rows-7 gap-1 text-[0.65rem] text-ink-muted">
          {firstWeek.map(({ date }, row) => (
            <span key={date} className="flex h-5 items-center sm:h-6">
              {row % 2 === 0 ? formatDay(date, { weekday: 'short' }) : ''}
            </span>
          ))}
        </div>
        <div className="relative">
          <ol
            aria-label={`${habit.name}, last ${HEATMAP_WEEKS} weeks`}
            className="grid grid-flow-col grid-rows-7 gap-1"
          >
            {weeks.flatMap((week, column) =>
              week.days.map(({ date, status }, row) => {
                const blank = !isEditableDay(status);
                return (
                  <li key={date} className="flex">
                    <span
                      className={`block size-5 rounded-sm sm:size-6 ${CELL_STYLES[status]} ${
                        date === today ? 'outline-2 outline-offset-1 outline-ink' : ''
                      } ${appear && !blank ? 'motion-safe:animate-cell-in' : ''}`}
                      style={
                        appear
                          ? ({
                              '--cell-delay': `${column * WEEK_STAGGER_MS + row * DAY_STAGGER_MS}ms`,
                            } as CSSProperties)
                          : undefined
                      }
                      {...(blank
                        ? { 'aria-hidden': true }
                        : {
                            role: 'img',
                            'aria-label': `${formatDay(date)}: ${heatmapDayLabel(habit.kind, status)}`,
                          })}
                    />
                  </li>
                );
              }),
            )}
          </ol>
          {/* A button over each week's column: it lines up with the cells (same columns and gap). */}
          {onSelectWeek && (
            <div className="absolute inset-0 grid auto-cols-[1.25rem] grid-flow-col gap-1 sm:auto-cols-[1.5rem]">
              {weeks.map((week) =>
                week.days.some(({ status }) => isEditableDay(status)) ? (
                  <button
                    key={week.start}
                    type="button"
                    aria-label={`Edit the week of ${formatDay(week.start, { day: 'numeric', month: 'long' })}`}
                    aria-haspopup="dialog"
                    onClick={() => onSelectWeek(week.start)}
                    className="press -mx-0.5 -my-1 rounded-md hover:bg-ink/5 active:bg-ink/10"
                  />
                ) : (
                  <span key={week.start} aria-hidden="true" />
                ),
              )}
            </div>
          )}
        </div>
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
