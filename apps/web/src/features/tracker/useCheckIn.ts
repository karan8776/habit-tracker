import {
  type CheckInRequest,
  currentStreak,
  type EntryFacts,
  type Habit,
  habitVotes,
  type LocalDate,
  milestoneReached,
  streakUnit,
  type Weekday,
  weekProgress,
} from '@habit/shared';
import { useCallback } from 'react';
import { useSettings } from '../../api/account';
import { useIdentities } from '../../api/designer';
import { useEntries, useTrackerActions } from '../../api/tracker';
import { useToast } from '../../components/toast-context';
import { useToday } from '../../lib/useToday';
import { checkInMessage } from './feedback';
import { useCelebrateMilestone } from './milestone-context';

/**
 * Logs (or, with `null`, clears) one day of one habit, then gives the immediate feedback of
 * docs/modules/02-tracker.md §3.3: a toast with the streak and the identity vote, an Undo, and on
 * a milestone a celebration sheet (docs/08-mobile-app-experience.md §4.3). Returns false if the
 * check-in was refused (the toast says why).
 */
export function useCheckIn() {
  const actions = useTrackerActions();
  const toast = useToast();
  const celebrate = useCelebrateMilestone();
  const entries = useEntries().data;
  const identities = useIdentities().data;
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const today = useToday();

  return useCallback(
    (habit: Habit, date: LocalDate, request: CheckInRequest | null): boolean => {
      const before = entries ?? [];
      const previous = before.find((e) => e.habitId === habit.id && e.date === date);
      const undo = {
        label: 'Undo',
        onClick: () => actions.restore(habit, date, previous, today),
      };

      if (request === null) {
        if (previous) {
          actions.clear(habit, date);
          toast.show({ message: 'Check-in removed.', action: undo });
        }
        return true;
      }

      const result = actions.checkIn(habit, date, request, today);
      if (!result.ok) {
        toast.show({ message: result.issues[0]?.message ?? 'That couldn’t be logged.' });
        return false;
      }

      const after: EntryFacts[] = [
        ...before.filter((e) => e.habitId !== habit.id || e.date !== date),
        { habitId: habit.id, date, status: result.input.status, value: result.input.value },
      ];
      const options = { today, weekStartsOn };
      const identity = identities?.find((item) => item.id === habit.identityId)?.statement;
      toast.show({
        message: checkInMessage({
          habit,
          status: result.input.status,
          streak: currentStreak(habit, after, options),
          unit: streakUnit(habit, today),
          week: weekProgress(habit, after, date, options),
          identity,
        }),
        action: undo,
      });
      const milestone = milestoneReached(habitVotes(habit, before), habitVotes(habit, after));
      if (milestone) celebrate({ milestone, habit, identity });
      return true;
    },
    [actions, celebrate, entries, identities, toast, today, weekStartsOn],
  );
}
