import { type LocalDate, toLocalDate } from '@habit/shared';
import { useEffect, useState } from 'react';

/** How often an open tab re-checks the date, so it rolls over soon after midnight. */
export const TODAY_CHECK_INTERVAL_MS = 30_000;

/**
 * The device's local date, kept current (docs/modules/02-tracker.md §4, rule 2): re-read when the
 * app regains focus or becomes visible, and every 30 s while open, so a tab left open past
 * midnight rolls over to the new day.
 */
export function useToday(): LocalDate {
  const [today, setToday] = useState(() => toLocalDate());
  useEffect(() => {
    // Same string → React skips the re-render.
    const update = () => setToday(toLocalDate());
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    const timer = setInterval(update, TODAY_CHECK_INTERVAL_MS);
    update();
    return () => {
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
      clearInterval(timer);
    };
  }, []);
  return today;
}
