import { MotionGlobalConfig, useReducedMotion } from 'motion/react';

/**
 * Whether a finished flow plays its success animation (SuccessOverlay) before moving on: not with
 * reduced motion (it moves on at once, and the next screen says it's saved), nor where animations
 * are skipped (unit tests).
 */
export function useSuccessAnimation(): boolean {
  const reduceMotion = useReducedMotion();
  return !reduceMotion && !MotionGlobalConfig.skipAnimations;
}
