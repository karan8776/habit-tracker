import { type ReactNode, useId } from 'react';

interface CardProps {
  title: string;
  description?: ReactNode;
  /** Shown on the right of the title, e.g. a link or the sync status. */
  action?: ReactNode;
  children: ReactNode;
}

/** A titled section of a page (Settings → Account, Preferences…). */
export function Card({ title, description, action, children }: CardProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={headingId} className="text-lg font-semibold">
            {title}
          </h2>
          {description && <div className="mt-1 text-sm text-ink-muted">{description}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
