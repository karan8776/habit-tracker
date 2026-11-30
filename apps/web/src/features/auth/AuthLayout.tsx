import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { BrandMark } from '../../components/icons';
import { SPRING } from '../../components/motion/transitions';

interface AuthLayoutProps {
  title: string;
  subtitle: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}

/**
 * Log in and Sign up: the only screens available when logged out. A brand hero (the logo pops in
 * once), then the form; on a phone the form sits directly on the page, from `md` up in a card.
 */
export function AuthLayout({ title, subtitle, footer, children }: AuthLayoutProps) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-6"
    >
      <title>{`${title} · Habit Tracker`}</title>
      <div className="mb-8 flex flex-col items-center text-center">
        <m.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={SPRING.snappy}
        >
          <BrandMark className="size-16 drop-shadow-sm" />
        </m.div>
        <p className="mt-3 font-semibold tracking-tight text-ink-muted">Habit Tracker</p>
      </div>
      <h1 className="text-title-1 md:text-large-title">{title}</h1>
      <div className="mt-2 text-ink-muted">{subtitle}</div>
      <div className="mt-6 md:rounded-card md:border md:border-line md:bg-surface md:p-6">
        {children}
      </div>
      <p className="mt-6 text-center text-sm text-ink-muted">{footer}</p>
    </main>
  );
}

/**
 * The form's main button, kept at the bottom of the screen above the keyboard
 * (`--keyboard-inset`, from useKeyboardInset) so it is always in reach of a thumb.
 */
export function AuthSubmit({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-(--keyboard-inset,0px) z-10 -mx-4 flex flex-col gap-2 bg-canvas/85 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
      {children}
    </div>
  );
}
