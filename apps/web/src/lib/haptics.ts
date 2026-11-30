import { safeLocalStorage } from './storage';

/**
 * A short vibration as touch feedback (docs/08-mobile-app-experience.md §2, §4.3).
 *
 * Only Android browsers can vibrate (`navigator.vibrate`); iPhone Safari has no API for it, so
 * there this does nothing. Haptics are always an extra: every action also shows its result on
 * screen. Off when the device asks for reduced motion.
 */
/** Settings → Preferences → Haptic feedback. On unless the person turned it off on this device. */
export const HAPTICS_STORAGE_KEY = 'habit-tracker:haptics';
export const hapticsEnabled = () => safeLocalStorage.get(HAPTICS_STORAGE_KEY) !== 'off';
export const setHapticsEnabled = (enabled: boolean) =>
  enabled
    ? safeLocalStorage.remove(HAPTICS_STORAGE_KEY)
    : safeLocalStorage.set(HAPTICS_STORAGE_KEY, 'off');

export type Haptic = 'tick' | 'success';

const PATTERNS: Record<Haptic, number | number[]> = {
  /** A check-in, a toggle: one light tap. */
  tick: 10,
  /** A celebration: two taps. */
  success: [12, 60, 18],
};

export function haptic(kind: Haptic = 'tick'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (!hapticsEnabled()) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Blocked by the browser (e.g. no user gesture yet, or a permissions policy): it's optional.
  }
}
