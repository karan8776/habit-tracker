import type { ReactNode } from 'react';

interface EmptyStateProps {
  /** One of the illustrations (components/illustrations.tsx). */
  art: ReactNode;
  title: string;
  children?: ReactNode;
}

/** Nothing to show yet: a small illustration, a friendly line and what to do next. */
export function EmptyState({ art, title, children }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-card border border-line bg-surface px-6 py-8 text-center">
      {art}
      <p className="mt-3 text-headline">{title}</p>
      {children && (
        <div className="mt-1 flex flex-col items-center text-sm text-ink-muted">{children}</div>
      )}
    </div>
  );
}
