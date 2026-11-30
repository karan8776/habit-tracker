import { type CSSProperties, type KeyboardEvent, type ReactNode, useId } from 'react';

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

const SEGMENT =
  'press relative flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[calc(var(--radius-control)-0.25rem)] px-2 text-sm font-medium';

/**
 * A choice between a few views of one screen (docs/08-mobile-app-experience.md §4.4), like Habits'
 * Active · Paused · Archived: equal segments in a track, the chosen one on a raised indicator that
 * slides to the segment you tap. They're radio buttons (Tab, then the arrow keys). The indicator
 * is one layer moved with a CSS transform, like the tab bar's pill: it works before Motion has
 * loaded, and with reduced motion it simply jumps.
 *
 * For sections of a screen that each show their own content, use `SegmentedTabs`.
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
    <Track
      role="radiogroup"
      label={label}
      index={index}
      count={segments.length}
      className={className}
    >
      {segments.map((segment) => {
        const checked = segment.value === value;
        return (
          <label
            key={segment.value}
            className={`${SEGMENT} has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${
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
            <SegmentLabel segment={segment} checked={checked} />
          </label>
        );
      })}
    </Track>
  );
}

interface SegmentedTabsProps<T extends string> extends SegmentedControlProps<T> {
  /**
   * The id of a segment's tab. Its panel (`SegmentPanel`) has the id `${tabId}-panel`. Ids are
   * page-wide: build them on a `useId()`.
   */
  tabId: (value: T) => string;
}

/**
 * The segmented control as tabs: sections of one screen, each with its own content (Habit
 * detail's Progress · Design · Plans · Slip-ups). The same track and sliding indicator, with the
 * WAI-ARIA tabs pattern: Tab reaches the chosen segment, the arrow keys (and Home / End) choose
 * another, and each section's content is a `SegmentPanel`.
 */
export function SegmentedTabs<T extends string>({
  label,
  value,
  segments,
  onChange,
  tabId,
  className = '',
}: SegmentedTabsProps<T>) {
  const index = segments.findIndex((segment) => segment.value === value);

  const onKeyDown = (event: KeyboardEvent) => {
    const last = segments.length - 1;
    const from = Math.max(index, 0);
    const next =
      event.key === 'ArrowRight'
        ? from === last
          ? 0
          : from + 1
        : event.key === 'ArrowLeft'
          ? from === 0
            ? last
            : from - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : undefined;
    const segment = next === undefined ? undefined : segments[next];
    if (!segment) return;
    event.preventDefault();
    onChange(segment.value);
    document.getElementById(tabId(segment.value))?.focus();
  };

  return (
    <Track
      role="tablist"
      label={label}
      index={index}
      count={segments.length}
      className={className}
      onKeyDown={onKeyDown}
    >
      {segments.map((segment) => {
        const selected = segment.value === value;
        const id = tabId(segment.value);
        return (
          <button
            key={segment.value}
            type="button"
            role="tab"
            id={id}
            aria-selected={selected}
            aria-controls={`${id}-panel`}
            aria-label={segment.name}
            // Roving focus: Tab stops on the chosen tab only; the arrow keys move between them.
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(segment.value)}
            className={`${SEGMENT} ${selected ? 'text-ink' : 'text-ink-muted hover:text-ink'}`}
          >
            <SegmentLabel segment={segment} checked={selected} />
          </button>
        );
      })}
    </Track>
  );
}

/** The content of one section of `SegmentedTabs`, labelled by its tab. */
export function SegmentPanel({
  tabId,
  className = '',
  children,
}: {
  tabId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${tabId}-panel`}
      aria-labelledby={tabId}
      // Reachable with Tab after the tabs, even when it starts with something that isn't (stats).
      tabIndex={0}
      className={`rounded-card focus-visible:outline-offset-4 ${className}`}
    >
      {children}
    </div>
  );
}

interface TrackProps {
  role: 'radiogroup' | 'tablist';
  label: string;
  index: number;
  count: number;
  className: string;
  onKeyDown?: (event: KeyboardEvent) => void;
  children: ReactNode;
}

/** The track and the raised indicator, which slides to segment `index`. */
function Track({ role, label, index, count, className, onKeyDown, children }: TrackProps) {
  return (
    <div
      role={role}
      aria-label={label}
      onKeyDown={onKeyDown}
      style={{ '--segments': count, '--segment': Math.max(index, 0) } as CSSProperties}
      className={`relative grid auto-cols-fr grid-flow-col rounded-control bg-surface-muted p-1 select-none ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/var(--segments))] translate-x-[calc(var(--segment)*100%)] rounded-[calc(var(--radius-control)-0.25rem)] bg-surface shadow-raised motion-safe:transition-transform motion-safe:duration-(--duration-base) motion-safe:ease-standard ${
          index < 0 ? 'opacity-0' : ''
        }`}
      />
      {children}
    </div>
  );
}

function SegmentLabel<T extends string>({
  segment,
  checked,
}: {
  segment: Segment<T>;
  checked: boolean;
}) {
  return (
    <>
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
    </>
  );
}
