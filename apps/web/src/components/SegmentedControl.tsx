import { type CSSProperties, type ReactNode, useId } from 'react';

export interface Segment<T extends string> {
  value: T;
  /** What the segment says. */
  label: ReactNode;
  /** A small number after the label, like how many items it shows. */
  count?: number;
  /** The accessible name, when the label alone isn't it (e.g. "Active (3)"). */
  name?: string;
}

interface SegmentedControlProps<T extends string> {
  /** Names the group for screen readers (it isn't shown). */
  label: string;
  value: T;
  segments: readonly Segment<T>[];
  onChange: (value: T) => void;
  className?: string;
}

/**
 * A choice between a few views of one screen (docs/08-mobile-app-experience.md §4.4), like Habits'
 * Active · Paused · Archived: equal segments in a track, the chosen one on a raised indicator that
 * slides to the segment you tap. They're radio buttons (Tab, then the arrow keys). The indicator
 * is one layer moved with a CSS transform, like the tab bar's pill: it works before Motion has
 * loaded, and with reduced motion it simply jumps.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  segments,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  const name = useId();
  const index = segments.findIndex((segment) => segment.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{ '--segments': segments.length, '--segment': Math.max(index, 0) } as CSSProperties}
      className={`relative grid auto-cols-fr grid-flow-col rounded-control bg-surface-muted p-1 select-none ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/var(--segments))] translate-x-[calc(var(--segment)*100%)] rounded-[calc(var(--radius-control)-0.25rem)] bg-surface shadow-raised motion-safe:transition-transform motion-safe:duration-(--duration-base) motion-safe:ease-standard ${
          index < 0 ? 'opacity-0' : ''
        }`}
      />
      {segments.map((segment) => {
        const checked = segment.value === value;
        return (
          <label
            key={segment.value}
            className={`press relative flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[calc(var(--radius-control)-0.25rem)] px-2 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${
              checked ? 'text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <input
              type="radio"
              name={name}
              aria-label={segment.name}
              // Invisible but covering the whole segment: the real input takes the click and focus.
              className="absolute inset-0 cursor-pointer appearance-none opacity-0"
              checked={checked}
              onChange={() => onChange(segment.value)}
            />
            <span className="truncate">{segment.label}</span>
            {segment.count !== undefined && (
              <span
                aria-hidden={segment.name ? true : undefined}
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  checked ? 'bg-brand-soft text-brand-strong' : 'bg-line/60'
                }`}
              >
                {segment.count}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
