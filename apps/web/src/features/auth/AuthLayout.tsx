import type { ReactNode } from 'react';
import { BrandMark } from '../../components/icons';

interface AuthLayoutProps {
  title: string;
  subtitle: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}

/** Log in and Sign up: the only screens available when logged out. */
export function AuthLayout({ title, subtitle, footer, children }: AuthLayoutProps) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10"
    >
      <title>{`${title} · Habit Tracker`}</title>
      <p className="mb-8 flex items-center gap-2.5 font-semibold tracking-tight">
        <BrandMark className="size-8" />
        Habit Tracker
      </p>
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
      <div className="mt-2 text-ink-muted">{subtitle}</div>
      <div className="mt-6 rounded-2xl border border-line bg-surface p-5 md:p-6">{children}</div>
      <p className="mt-6 text-center text-sm text-ink-muted">{footer}</p>
    </main>
  );
}
