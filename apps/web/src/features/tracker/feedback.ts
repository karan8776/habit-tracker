import {
  type CompletionMilestone,
  type EntryStatus,
  type Habit,
  type LocalDate,
  measureTarget,
  type Measure,
  type NeverMissTwice,
  type WeekProgress,
} from '@habit/shared';
import { relativeDay } from '../../lib/format';

/* What the tracker says back (Law 4: make it satisfying). Pure, so every message is tested. */

export interface CheckInFeedbackInput {
  habit: Pick<Habit, 'kind'>;
  status: EntryStatus;
  /** The streak after the check-in, and what it counts. */
  streak: number;
  unit: 'day' | 'week';
  /** For timesPerWeek habits: the week after the check-in. */
  week?: WeekProgress;
  /** The identity the habit votes for. */
  identity?: string;
}

const streakText = (streak: number, unit: 'day' | 'week') =>
  `🔥 ${streak}${unit === 'week' ? (streak === 1 ? ' week' : ' weeks') : ''}`;

/** The toast after a check-in: "🔥 13 · +1 vote for I am a runner". */
export function checkInMessage({
  habit,
  status,
  streak,
  unit,
  week,
  identity,
}: CheckInFeedbackInput): string {
  if (status === 'skipped') return 'Skipped. Planned rest doesn’t break your streak.';
  if (status === 'missed') {
    return habit.kind === 'break'
      ? 'Logged. One slip doesn’t undo your progress. Never miss twice.'
      : 'Logged. Missing once is an accident. Never miss twice: show up next time, even small.';
  }
  const progress =
    week && !week.reached ? `${week.completions} / ${week.target} this week` : undefined;
  const lead = status === 'minimum' ? 'The 2-minute version counts. ' : '';
  const parts = [
    progress ?? (streak > 0 ? streakText(streak, unit) : undefined),
    identity ? `+1 vote for ${identity}` : '+1 vote',
  ];
  return lead + parts.filter(Boolean).join(' · ');
}

export interface MilestoneMessage {
  title: string;
  message: string;
}

/** Small celebrations with a book-themed message (§3.3). 66 is an average, never a deadline. */
export const MILESTONE_MESSAGES: Record<CompletionMilestone, MilestoneMessage> = {
  7: {
    title: '7 votes',
    message: 'A week of showing up. Every action is a vote for the person you want to become.',
  },
  21: {
    title: '21 votes',
    message: 'The evidence is piling up. You’re becoming someone who does this.',
  },
  30: {
    title: '30 votes',
    message: 'Small habits compound. 1% better each time adds up to something big.',
  },
  66: {
    title: '66 votes',
    message:
      '66 days is a commonly cited average for a habit to feel automatic. It’s a milestone, not a finish line: keep the system going.',
  },
  100: {
    title: '100 votes',
    message:
      'A hundred votes. You don’t rise to the level of your goals, you fall to your systems.',
  },
};

/** "12 / 20 push-ups", "10 / 30 min", or undefined for a yes / no habit. */
export function valueText(measure: Measure, value: number | null): string | undefined {
  const target = measureTarget(measure);
  if (target === undefined) return undefined;
  const unit = measure.type === 'count' ? measure.unit : 'min';
  return value === null ? `${target} ${unit}` : `${value} / ${target} ${unit}`;
}

/**
 * The never-miss-twice banner's words (docs/03-data-model.md §5.4). With a slip logged for the
 * missed day, its recovery action replaces the generic 2-minute text (Module 3 §3.3).
 */
export function recoveryText(
  habit: Pick<Habit, 'name' | 'kind' | 'design'>,
  state: NeverMissTwice,
  today: LocalDate,
  recoveryAction?: string,
): { title: string; message: string } {
  const twoMinute = habit.design.easy.twoMinuteVersion;
  const missed = state.lastMissed;
  const when =
    missed?.kind === 'week' ? 'last week' : missed ? relativeDay(missed.start, today) : 'recently';
  if (recoveryAction) {
    const lead =
      state.state === 'missed-twice'
        ? 'Missing twice is the start of a new habit, so restart small.'
        : habit.kind === 'break'
          ? `You slipped on “${habit.name}” ${when}.`
          : `You missed “${habit.name}” ${when}.`;
    return {
      title: state.state === 'missed-twice' ? 'Restart small' : 'Never miss twice',
      message: `${lead} Your next step: ${recoveryAction}`,
    };
  }
  if (state.state === 'missed-twice') {
    return {
      title: 'Restart small',
      message:
        habit.kind === 'break'
          ? `Missing twice is the start of a new habit. Restart today with one clean day of “${habit.name}”.`
          : `Missing twice is the start of a new habit. Restart small today: ${twoMinute ?? habit.name}.`,
    };
  }
  return {
    title: 'Never miss twice',
    message:
      habit.kind === 'break'
        ? `You slipped on “${habit.name}” ${when}. Missing once is an accident: stay clean today.`
        : `You missed “${habit.name}” ${when}. Do the 2-minute version today: ${twoMinute ?? habit.name}.`,
  };
}
