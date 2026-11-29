import { LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

// Motion's animation engine (gestures, drag, layout) is a separate chunk, loaded after the first
// paint, so the app starts as fast as before (docs/08-mobile-app-experience.md §5).
const loadFeatures = () => import('./features').then((module) => module.default);

/**
 * Animation for the whole app. Components animate with `m.*` (from `motion/react`), never
 * `motion.*`: `strict` makes that an error, because `motion.*` would bundle the whole engine.
 * With the device's "reduce motion" setting, Motion skips movement and keeps fades.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
