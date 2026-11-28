import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  eyebrow?: ReactNode;
  /** Shown on the right of the eyebrow row, e.g. the sync status. */
  aside?: ReactNode;
  children?: ReactNode;
}

/** Page title block. Also sets the browser tab title (React 19 hoists <title> into <head>). */
export function PageHeader({ title, eyebrow, aside, children }: PageHeaderProps) {
  return (
    <header className="mb-6">
      <title>{`${title} · Habit Tracker`}</title>
      {(eyebrow || aside) && (
        <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {eyebrow && <div className="text-sm font-medium text-ink-muted">{eyebrow}</div>}
          {aside && <div className="ml-auto">{aside}</div>}
        </div>
      )}
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
      {children && <div className="mt-2 text-ink-muted">{children}</div>}
    </header>
  );
}
