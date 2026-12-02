import type { Habit, HabitEntry, Identity, ObstaclePlan, Settings, SlipUp } from '@habit/shared';
import { useMemo } from 'react';
import { useSettings } from './account';
import { useHabits, useIdentities } from './designer';
import { usePlans, useSlipUps } from './slip-ups';
import { useEntries } from './tracker';

/** Everything the device keeps cached that stats are computed from. */
export interface TrackerFacts {
  habits: Habit[];
  identities: Identity[];
  entries: HabitEntry[];
  slipUps: SlipUp[];
  plans: ObstaclePlan[];
  settings: Settings;
}

/**
 * The habits, identities, check-ins, slip-ups, plans and settings the Tracker already keeps cached
 * (all of them: docs/06-api-and-sync.md §5), together, once every one is loaded. Insights and the
 * monthly and annual reviews compute their numbers from these on the device, with the same shared
 * rules as the API, so they work offline and need no request of their own.
 */
export function useTrackerFacts() {
  const habits = useHabits();
  const identities = useIdentities();
  const entries = useEntries();
  const slipUps = useSlipUps();
  const plans = usePlans();
  const settings = useSettings();

  const data = useMemo<TrackerFacts | undefined>(
    () =>
      habits.data && identities.data && entries.data && slipUps.data && plans.data && settings.data
        ? {
            habits: habits.data,
            identities: identities.data,
            entries: entries.data,
            slipUps: slipUps.data,
            plans: plans.data,
            settings: settings.data,
          }
        : undefined,
    [habits.data, identities.data, entries.data, slipUps.data, plans.data, settings.data],
  );

  const queries = [habits, identities, entries, slipUps, plans, settings];
  return {
    data,
    error: queries.find((query) => query.error)?.error ?? null,
    refetch: () => {
      for (const query of queries) void query.refetch();
    },
  };
}
