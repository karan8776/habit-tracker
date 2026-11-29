import type { DayOverview, LocalDate } from '@habit/shared';
import { useState } from 'react';
import { CheckIcon } from '../../components/icons';
import { ProgressRing } from '../../components/motion/ProgressRing';
import { formatDay } from '../../lib/format';
import { quoteOfTheDay } from './quotes';
import { greeting, progressText, weekDayLabel } from './today-text';

interface TodaySummaryProps {
  today: LocalDate;
  name: string | null;
  /** Today's habits: completed out of due (`dayProgress`). Left out while loading. */
  progress?: { completed: number; due: number };
  /** The week strip (`weekOverview`). Left out while loading, or without habits. */
  week?: DayOverview[];
}

/**
 * The top of Today, under its title (docs/08-mobile-app-experience.md §4.2): a greeting, how the
 * day is going (in words and as a ring), the quote of the day as one line, and this week at a
 * glance (read-only: back-filling a day stays on the habit's page).
 */
export function TodaySummary({ today, name, progress, week }: TodaySummaryProps) {
  const showProgress = progress !== undefined && progress.due > 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-headline text-ink">{greeting(new Date(), name)}</p>
          {showProgress && <p className="text-sm font-medium text-ink">{progressText(progress)}</p>}
          <QuoteOfTheDay today={today} />
        </div>
        {showProgress && (
          <ProgressRing
            value={progress.completed / progress.due}
            size={64}
            thickness={6}
            className="text-brand"
          >
            <span className="text-sm font-bold text-ink tabular-nums">
              {progress.completed}/{progress.due}
            </span>
          </ProgressRing>
        )}
      </div>
      {week && <WeekStrip week={week} today={today} />}
    </div>
  );
}

/** One muted line; tap it to read the whole quote (screen readers always get all of it). */
function QuoteOfTheDay({ today }: { today: LocalDate }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="press mt-0.5 block w-full rounded-control text-left text-sm text-ink-muted italic"
    >
      <span className={open ? undefined : 'line-clamp-1'}>“{quoteOfTheDay(today)}”</span>
    </button>
  );
}

/** This week, a mini ring per day: completed out of that day's habits. */
function WeekStrip({ week, today }: { week: DayOverview[]; today: LocalDate }) {
  return (
    <ol aria-label="This week" className="grid grid-cols-7 gap-1">
      {week.map((day) => {
        const isToday = day.date === today;
        const complete = day.due > 0 && day.completed === day.due;
        return (
          <li
            key={day.date}
            aria-current={isToday ? 'date' : undefined}
            className={`flex flex-col items-center gap-1 rounded-control py-1.5 ${
              isToday ? 'bg-brand-soft' : ''
            }`}
          >
            <span
              aria-hidden="true"
              className={`text-xs font-semibold ${isToday ? 'text-brand' : 'text-ink-muted'}`}
            >
              {formatDay(day.date, { weekday: 'narrow' })}
            </span>
            <ProgressRing
              value={day.due === 0 ? 0 : day.completed / day.due}
              size={28}
              thickness={3.5}
              className="text-brand"
              dashedTrack={day.future}
            >
              {complete ? <CheckIcon className="size-3.5 text-brand" strokeWidth={3} /> : null}
            </ProgressRing>
            <span className="sr-only">{weekDayLabel(day)}</span>
          </li>
        );
      })}
    </ol>
  );
}
