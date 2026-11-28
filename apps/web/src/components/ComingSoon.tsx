import type { ReactNode } from 'react';

interface ComingSoonProps {
  phase: number;
  title: string;
  children: ReactNode;
}

/** Placeholder card for a feature that a later roadmap phase builds (docs/05-roadmap.md). */
export function ComingSoon({ phase, title, children }: ComingSoonProps) {
  return (
    <section className="rounded-2xl border border-dashed border-line bg-surface p-5 md:p-6">
      <p className="mb-2 inline-flex rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-strong">
        Coming in Phase {phase}
      </p>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-muted">{children}</div>
    </section>
  );
}
