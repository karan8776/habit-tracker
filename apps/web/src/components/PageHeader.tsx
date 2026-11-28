import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  eyebrow?: ReactNode;
  children?: ReactNode;
}

/** Page title block. Also sets the browser tab title (React 19 hoists <title> into <head>). */
export function PageHeader({ title, eyebrow, children }: PageHeaderProps) {
  return (
    <header className="mb-6">
      <title>{`${title} · Habit Tracker`}</title>
      {eyebrow && <p className="mb-1 text-sm font-medium text-ink-muted">{eyebrow}</p>}
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
      {children && <div className="mt-2 text-ink-muted">{children}</div>}
    </header>
  );
}
