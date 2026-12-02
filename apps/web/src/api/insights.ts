import { buildWindowInsights, type InsightsQuery, type LocalDate } from '@habit/shared';
import { useMemo } from 'react';
import { useTrackerFacts } from './tracker-facts';

/**
 * The Insights dashboard for the last `days` days, computed on the device from the habits,
 * check-ins, slip-ups and plans the Tracker already keeps cached, with the same shared rules as
 * `GET /insights` (which the web app doesn't call). So it works offline, and switching the window
 * is instant.
 */
export function useInsights(days: InsightsQuery['days'], today: LocalDate) {
  const facts = useTrackerFacts();
  const data = useMemo(() => {
    if (!facts.data) return undefined;
    const { habits, entries, slipUps, plans, settings } = facts.data;
    return buildWindowInsights(habits, entries, slipUps, plans, {
      today,
      weekStartsOn: settings.weekStartsOn,
      days,
    });
  }, [facts.data, today, days]);
  return { data, error: facts.error, refetch: facts.refetch };
}
