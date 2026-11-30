import type { CSSProperties } from 'react';

interface SkeletonProps {
  className?: string;
  style?: CSSProperties;
}

/**
 * A grey placeholder in the shape of what is loading (docs/08-mobile-app-experience.md §4.10).
 * It pulses slowly, and holds still when the device asks for reduced motion.
 */
export function Skeleton({ className = '', style }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={`rounded-control bg-surface-muted motion-safe:animate-pulse ${className}`}
    />
  );
}

/** Rows of card-shaped placeholders: the default look of a list that is loading. */
export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-card border border-line bg-surface p-4"
        >
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
