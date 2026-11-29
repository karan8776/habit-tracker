import {
  addDays,
  currentStreak,
  dayProgress,
  dayStatus,
  type Habit,
  habitsForToday,
  latestRecovery,
  type LocalDate,
  measureOn,
  measureTarget,
  neverMissTwiceState,
  streakUnit,
  type Weekday,
  weekProgress,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { useSettings } from '../../api/account';
import { useHabits } from '../../api/designer';
import { useSlipUps } from '../../api/slip-ups';
import { useEntries } from '../../api/tracker';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { ScreenHeader } from '../../components/ScreenHeader';
import { formatDay } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { SlipUpSheet } from '../slip-ups/SlipUpSheet';
import { CheckInSheet } from './CheckInSheet';
import { HabitRow } from './HabitRow';
import { quoteOfTheDay } from './quotes';
import { RecoveryBanner } from './RecoveryBanner';
import { useCheckIn } from './useCheckIn';

/**
 * Each opening of a sheet gets its own key: one reopened while the last is still sliding away is
 * a new sheet, not the old one coming back with its old state.
 */
interface OpenSheet {
  habitId: string;
  view: 'menu' | 'value';
  key: string;
}

interface OpenSlip {
  habitId: string;
  date: LocalDate;
  key: string;
}

const sheetKey = () => crypto.randomUUID();

/**
 * Today (docs/modules/02-tracker.md §3.1): the habits due today with their cues, ordered by time,
 * one tap to check in, and the never-miss-twice banners on top. "Today" follows the device's
 * calendar and rolls over at midnight.
 */
export function TodayPage() {
  const today = useToday();
  const habits = useHabits();
  const entries = useEntries();
  const slipUps = useSlipUps().data ?? [];
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const checkIn = useCheckIn();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [slip, setSlip] = useState<OpenSlip | null>(null);

  const header = (aside?: ReactNode) => (
    <ScreenHeader title="Today" eyebrow={formatDay(today)} sync>
      {aside}
      <blockquote className="mt-2 italic">“{quoteOfTheDay(today)}”</blockquote>
    </ScreenHeader>
  );

  if (!habits.data || !entries.data) {
    const error = habits.error ?? entries.error;
    return (
      <>
        {header()}
        <LoadState
          error={error}
          onRetry={() => void Promise.all([habits.refetch(), entries.refetch()])}
        />
      </>
    );
  }

  const all = habits.data;
  const log = entries.data;
  const options = { today, weekStartsOn };
  const due = habitsForToday(all, log, options);
  const active = all.filter((habit) => habit.status === 'active');
  const progress = dayProgress(due, log, today);
  const entryOf = (habit: Habit, date: LocalDate = today) =>
    log.find((entry) => entry.habitId === habit.id && entry.date === date);
  const yesterday = addDays(today, -1);

  const banners = due
    .map((habit) => {
      const state = neverMissTwiceState(habit, log, options);
      // A slip logged for the missed period: show its next step instead of the generic one.
      const recovery =
        state.lastMissed && latestRecovery(slipUps, habit.id, state.lastMissed.start);
      return { habit, state, recovery };
    })
    .filter(({ state }) => state.state !== 'on-track');

  const takesValue = (habit: Habit) => measureTarget(measureOn(habit, today)) !== undefined;
  const check = (habit: Habit) => {
    const entry = entryOf(habit);
    if (entry && (entry.status === 'done' || entry.status === 'minimum')) {
      checkIn(habit, today, null); // tapping again undoes it
    } else if (takesValue(habit)) {
      setSheet({ habitId: habit.id, view: 'value', key: sheetKey() });
    } else {
      checkIn(habit, today, { status: 'done' });
    }
  };
  const open = sheet && all.find((habit) => habit.id === sheet.habitId);
  const slipping = slip && all.find((habit) => habit.id === slip.habitId);

  return (
    <>
      {header(
        due.length > 0 && (
          <p className="font-medium text-ink">
            {progress.completed === progress.due && progress.due > 0
              ? `All ${progress.due} done today. That’s a vote for who you’re becoming.`
              : `${progress.completed} of ${progress.due} done today`}
          </p>
        ),
      )}

      <div className="space-y-4">
        {banners.map(({ habit, state, recovery }) => (
          <RecoveryBanner
            key={habit.id}
            habit={habit}
            state={state}
            today={today}
            recoveryAction={recovery?.recoveryAction}
            onDoIt={() => checkIn(habit, today, { status: 'minimum' })}
            onWhatGotInTheWay={
              recovery || !state.lastMissed
                ? undefined
                : () => setSlip({ habitId: habit.id, date: state.lastMissed!.end, key: sheetKey() })
            }
          />
        ))}

        <Card title="Due today" description="Each with its cue: when, where and after what.">
          {active.length === 0 ? (
            <div className="flex flex-col items-start gap-3 text-sm text-ink-muted">
              <p>No active habits yet. Start small: one habit, designed on purpose.</p>
              <ButtonLink to="/habits/new">Design a habit</ButtonLink>
            </div>
          ) : due.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Nothing is due today. Rest is part of the plan: see you tomorrow.
            </p>
          ) : (
            <ul aria-label="Today’s habits" className="divide-y divide-line">
              {due.map((habit) => (
                <li key={habit.id}>
                  <HabitRow
                    habit={habit}
                    habits={all}
                    today={today}
                    entry={entryOf(habit)}
                    streak={currentStreak(habit, log, options)}
                    streakUnit={streakUnit(habit, today)}
                    week={weekProgress(habit, log, today, options)}
                    askAboutYesterday={
                      habit.kind === 'break' &&
                      dayStatus(habit, log, yesterday, today) === 'unlogged'
                    }
                    onCheck={() => check(habit)}
                    onMore={() => setSheet({ habitId: habit.id, view: 'menu', key: sheetKey() })}
                    onLogYesterday={(status) => {
                      if (checkIn(habit, yesterday, { status }) && status === 'missed') {
                        setSlip({ habitId: habit.id, date: yesterday, key: sheetKey() });
                      }
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Sheets slide away when they close (AnimatePresence keeps them until they're gone). */}
      <AnimatePresence>
        {open && sheet && (
          <CheckInSheet
            key={sheet.key}
            habit={open}
            date={today}
            today={today}
            entry={entryOf(open)}
            initialView={sheet.view}
            onSubmit={(request) => checkIn(open, today, request)}
            onClose={() => setSheet(null)}
            onSlipped={() => setSlip({ habitId: open.id, date: today, key: sheetKey() })}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {slipping && slip && (
          <SlipUpSheet
            key={slip.key}
            habit={slipping}
            date={slip.date}
            today={today}
            onClose={() => setSlip(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
