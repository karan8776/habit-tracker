import type { DayOverview, LocalDate } from '@habit/shared';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { CheckIcon } from '../../components/icons';
import { AnimatedNumber } from '../../components/motion/AnimatedNumber';
import { Confetti } from '../../components/motion/Confetti';
import { ProgressRing } from '../../components/motion/ProgressRing';
import { TRANSITION } from '../../components/motion/transitions';
import { formatDay } from '../../lib/format';
import { haptic } from '../../lib/haptics';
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
        {showProgress && <DayRing progress={progress} />}
      </div>
      {week && <WeekStrip week={week} today={today} />}
    </div>
  );
}

/**
 * Today's ring: completed out of due, the count rolling as it changes. When the day becomes
 * complete on this screen (not when it already was), the ring glows and confetti bursts from it
 * (docs/08-mobile-app-experience.md §4.3 4); with reduced motion it only glows.
 */
function DayRing({ progress }: { progress: { completed: number; due: number } }) {
  const complete = progress.completed === progress.due;
  const [celebrations, setCelebrations] = useState(0);
  const [wasComplete, setWasComplete] = useState(complete);
  if (complete !== wasComplete) {
    setWasComplete(complete);
    if (complete) setCelebrations((count) => count + 1);
  }
  useEffect(() => {
    if (celebrations > 0) haptic('success');
  }, [celebrations]);

  return (
    <span className="relative shrink-0">
      <m.span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-brand blur-lg"
        initial={false}
        animate={
          complete ? { opacity: [0, 0.6, 0.3], scale: [0.6, 1.15, 1] } : { opacity: 0, scale: 0.6 }
        }
        transition={{ ...TRANSITION.base, duration: 0.6 }}
      />
      <ProgressRing
        value={progress.completed / progress.due}
        size={64}
        thickness={6}
        className="text-brand"
      >
        <span className="inline-flex text-sm font-bold text-ink tabular-nums">
          <AnimatedNumber value={progress.completed} />/{progress.due}
        </span>
      </ProgressRing>
      {celebrations > 0 && <Confetti key={celebrations} />}
    </span>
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
