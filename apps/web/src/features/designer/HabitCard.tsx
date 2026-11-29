import { type HabitCardText, type HabitColor } from '@habit/shared';
import { useId } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';

interface HabitCardProps {
  card: HabitCardText;
  color?: HabitColor;
  /**
   * `preview`: the Designer's live preview, where parts not designed yet say so.
   * `full`: a saved habit, where empty parts are left out.
   */
  variant?: 'preview' | 'full';
  /** Accessible name of the card region. */
  label?: string;
}

/**
 * The Habit Card: the whole Four Laws design at a glance (docs/modules/01-habit-designer.md §3,
 * HD-8). The text comes from `habitCardText()` in @habit/shared.
 */
export function HabitCard({ card, color = 'teal', variant = 'full', label }: HabitCardProps) {
  const headingId = useId();
  const sections =
    variant === 'full'
      ? card.sections.filter((section) => section.lines.length > 0)
      : card.sections;

  return (
    <section
      aria-labelledby={label ? undefined : headingId}
      aria-label={label}
      className={`rounded-2xl border border-l-4 border-line bg-surface p-5 md:p-6 ${HABIT_COLOR_CLASSES[color].border}`}
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
        <h2 id={headingId} className="text-lg font-semibold">
          {card.heading}
        </h2>
        {card.identity && (
          <p className="text-sm text-ink-muted">
            Identity: <span className="font-medium text-ink">{card.identity}</span>
          </p>
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-[8rem_1fr] sm:gap-x-4">
        {sections.map((section) => (
          <div key={section.id} className="contents">
            <dt className="text-xs font-semibold tracking-wider text-ink-muted uppercase sm:pt-0.5">
              {section.title}
            </dt>
            <dd className="text-sm">
              {section.lines.length > 0 ? (
                <ul className="space-y-1">
                  {section.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <span className="text-ink-muted italic">Not designed yet</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
