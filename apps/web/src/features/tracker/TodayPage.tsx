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
  todaySections,
  type Weekday,
  weekOverview,
  weekProgress,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { useProfile, useSettings } from '../../api/account';
import { useHabits } from '../../api/designer';
import { useSlipUps } from '../../api/slip-ups';
import { useEntries } from '../../api/tracker';
import { useCurrentAccount } from '../../app/auth/auth-context';
import { ButtonLink } from '../../components/ButtonLink';
import { CheckIcon } from '../../components/icons';
import { ScreenHeader } from '../../components/ScreenHeader';
import { formatDay } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { SlipUpSheet } from '../slip-ups/SlipUpSheet';
import { CheckInSheet } from './CheckInSheet';
import { RecoveryBanners } from './RecoveryBanner';
import { DAY_PART_LABELS } from './today-text';
import { TodayHabitCard } from './TodayHabitCard';
import { TodaySummary } from './TodaySummary';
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
 * Today (docs/modules/02-tracker.md §3.1, docs/08-mobile-app-experience.md §4.2): how the day and
 * the week are going, compact never-miss-twice cards, then the habits due today with their cues,
 * in sections by the time of day and ordered by time, one tap to check in. "Today" follows the
 * device's calendar and rolls over at midnight.
 */
export function TodayPage() {
  const today = useToday();
  const habits = useHabits();
  const entries = useEntries();
  const slipUps = useSlipUps().data ?? [];
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  // The name as Settings last saw it (no request of its own), else as remembered at sign-in.
  const profile = useProfile({ fetch: false }).data;
  const account = useCurrentAccount();
  const name = profile ? profile.name : account.name;
  const checkIn = useCheckIn();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [slip, setSlip] = useState<OpenSlip | null>(null);

  const header = (summary: ReactNode) => (
    <ScreenHeader title="Today" eyebrow={formatDay(today)} sync>
      {summary}
    </ScreenHeader>
  );

  if (!habits.data || !entries.data) {
    const error = habits.error ?? entries.error;
    return (
      <>
        {header(<TodaySummary today={today} name={name} />)}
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
  const allDone = progress.due > 0 && progress.completed === progress.due;
  const entryOf = (habit: Habit, date: LocalDate = today) =>
    log.find((entry) => entry.habitId === habit.id && entry.date === date);
  const yesterday = addDays(today, -1);

  const banners = due
    .map((habit) => {
      const state = neverMissTwiceState(habit, log, options);
      // A slip logged for the missed period: show its next step instead of the generic one.
      const recovery =
        state.lastMissed && latestRecovery(slipUps, habit.id, state.lastMissed.start);
      return { habit, state, recoveryAction: recovery?.recoveryAction };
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
        <TodaySummary
          today={today}
          name={name}
          progress={progress}
          // The week strip needs something to show: a habit that is (or was) tracked.
          week={all.length > 0 ? weekOverview(all, log, options) : undefined}
        />,
      )}

      <div className="space-y-4">
        <RecoveryBanners
          banners={banners}
          today={today}
          onDoIt={(habit) => checkIn(habit, today, { status: 'minimum' })}
          onWhatGotInTheWay={({ habit, state }) =>
            setSlip({ habitId: habit.id, date: state.lastMissed!.end, key: sheetKey() })
          }
        />

        {active.length === 0 ? (
          <EmptyState icon="🌱" title="No active habits yet.">
            <p>Start small: one habit, designed on purpose.</p>
            <ButtonLink to="/habits/new" className="mt-4">
              Design a habit
            </ButtonLink>
          </EmptyState>
        ) : due.length === 0 ? (
          <EmptyState icon="🌙" title="Nothing is due today.">
            <p>Rest is part of the plan: see you tomorrow.</p>
          </EmptyState>
        ) : (
          <>
            {allDone && (
              <div className="flex items-center gap-3 rounded-card border border-line bg-brand-soft p-4">
                <span
                  aria-hidden="true"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-on-brand"
                >
                  <CheckIcon className="size-5" strokeWidth={3} />
                </span>
                <p className="text-sm text-ink">
                  <span className="font-semibold">All {progress.due} done.</span> That’s a vote for
                  who you’re becoming.
                </p>
              </div>
            )}

            {/* One list, so it reads as "Today's habits, N items"; each section's heading sits in
                its first item. */}
            <ul aria-label="Today’s habits" className="space-y-3">
              {todaySections(due).flatMap(({ part, habits: inPart }) =>
                inPart.map((habit, index) => (
                  <li key={habit.id} className={index === 0 ? 'not-first:pt-3' : undefined}>
                    {index === 0 && (
                      <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">
                        {DAY_PART_LABELS[part]}
                      </h2>
                    )}
                    <TodayHabitCard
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
                )),
              )}
            </ul>
          </>
        )}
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

/** Nothing to check in: a calm card, never a blank screen. */
function EmptyState({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-card border border-line bg-surface px-6 py-8 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-brand-soft text-2xl"
      >
        {icon}
      </span>
      <p className="mt-3 text-headline">{title}</p>
      <div className="mt-1 flex flex-col items-center text-sm text-ink-muted">{children}</div>
    </div>
  );
}
