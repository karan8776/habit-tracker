import { useEffect, useState } from 'react';

/** True once `value` has stayed true for `delayMs`, so quick blips (a 50 ms refetch) don't flash. */
export function useDelayedFlag(value: boolean, delayMs: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!value) return;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [value, delayMs]);
  return value && elapsed;
}
