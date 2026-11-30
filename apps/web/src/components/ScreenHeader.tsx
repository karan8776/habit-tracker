import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ChevronLeftIcon } from './icons';
import { Link } from './Link';
import { SyncPill, SyncProblems } from './SyncStatus';

interface ScreenHeaderProps {
  /** The large title (the page's h1, and the browser tab's title). */
  title: string;
  /** "Up": a ‹ button to the screen this one belongs to (Habit detail → Habits). */
  back?: { to: string; label: string };
  /** A line above the title, like Today's date. With no back button, it sits in the top bar. */
  eyebrow?: ReactNode;
  /** This device's sync status in the top bar, and changes that couldn't be saved. */
  sync?: boolean;
  /** Buttons on the right of the top bar. */
  actions?: ReactNode;
  /** Names the title for a shared-element transition (a habit's card → its page). */
  titleTransitionName?: string;
  /** The title in a card tinted with a colour (a habit's or an identity's page). */
  hero?: Hero;
  /** Under the title: a subtitle, a short intro. */
  children?: ReactNode;
}

interface Hero {
  /** Its colour, from the tokens: `var(--habit-teal)`, `var(--brand)`… */
  tint: string;
  /** Above the title, large: the habit's emoji. */
  icon?: ReactNode;
  /** Shared-element names for the card and its icon (a habit's card → its page). */
  transitionName?: string;
  iconTransitionName?: string;
}

/**
 * The top of every screen (docs/08-mobile-app-experience.md §4.1): a large title, and a 44 px top
 * bar above it with the back button, the sync status and actions. Render it first, directly in
 * the screen (not inside a wrapper), so the bar stays at the top while the page scrolls. Once content scrolls under the
 * bar it gets a blurred background; once the large title has gone under it, the bar shows the
 * title in small. The large title itself shrinks and fades as it goes, where the browser has
 * scroll-driven animations (CSS, styles/index.css).
 *
 * With `hero`, the title sits in a card tinted with the habit's (or the identity's) colour, its
 * emoji above it (docs/08-mobile-app-experience.md §4.5): a habit's card on Today or Habits morphs
 * into it. The whole card scrolls away under the bar.
 */
export function ScreenHeader({
  title,
  back,
  eyebrow,
  sync = false,
  actions,
  titleTransitionName,
  hero,
  children,
}: ScreenHeaderProps) {
  const top = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { scrolled, collapsed } = useCollapsingHeader(top, bar, heading);
  const eyebrowInBar = eyebrow && !back;

  // A fragment: the bar must be a direct child of the screen's content (<main>) to stay stuck
  // while the whole page scrolls (a sticky element only sticks inside its parent).
  return (
    <>
      <title>{`${title} · Habit Tracker`}</title>
      <div ref={top} aria-hidden="true" className="h-px" />
      <div
        ref={bar}
        data-scrolled={scrolled || undefined}
        data-collapsed={collapsed || undefined}
        className="group/bar sticky top-0 z-20 -mx-4 -mt-px border-b border-transparent px-4 pt-[env(safe-area-inset-top)] select-none data-scrolled:border-line data-scrolled:bg-canvas/85 data-scrolled:backdrop-blur-xl motion-safe:transition-colors motion-safe:duration-(--duration-fast) md:-mx-8 md:px-8"
      >
        <div className="relative flex h-11 items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center">
            {back ? (
              <Link
                to={back.to}
                aria-label={`Back to ${back.label}`}
                className="press -ml-2 inline-flex min-h-11 min-w-0 items-center gap-0.5 rounded-control pr-2 font-medium text-brand"
              >
                <ChevronLeftIcon className="size-6 shrink-0" />
                <span className="max-w-32 truncate">{back.label}</span>
              </Link>
            ) : (
              eyebrowInBar && (
                <div className="truncate text-sm font-medium text-ink-muted group-data-collapsed/bar:opacity-0 motion-safe:transition-opacity motion-safe:duration-(--duration-fast)">
                  {eyebrow}
                </div>
              )
            )}
          </div>
          {/* The small title, once the large one has scrolled away. Screen readers use the h1. */}
          <p
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 max-w-[calc(100%-12rem)] -translate-x-1/2 truncate text-headline opacity-0 group-data-collapsed/bar:opacity-100 motion-safe:transition-opacity motion-safe:duration-(--duration-fast)"
          >
            {title}
          </p>
          {(sync || actions) && (
            <div className="flex shrink-0 items-center gap-1">
              {actions}
              {sync && <SyncPill compact={collapsed} />}
            </div>
          )}
        </div>
      </div>

      <header className={hero ? 'mb-4 pt-1' : 'mb-6 pt-1'}>
        {eyebrow && !eyebrowInBar && (
          <div className="mb-1 text-sm font-medium text-ink-muted">{eyebrow}</div>
        )}
        {hero ? (
          <div
            className="hero-tint relative overflow-hidden rounded-card border p-5 [view-transition-class:habit-card]"
            style={
              {
                '--hero': hero.tint,
                viewTransitionName: hero.transitionName,
              } as CSSProperties
            }
          >
            {hero.icon && (
              <div
                aria-hidden="true"
                className="mb-3 grid size-14 place-items-center rounded-2xl bg-surface/80 text-3xl leading-none shadow-raised"
              >
                <span
                  className="[view-transition-class:habit-icon]"
                  style={
                    hero.iconTransitionName
                      ? { viewTransitionName: hero.iconTransitionName }
                      : undefined
                  }
                >
                  {hero.icon}
                </span>
              </div>
            )}
            <h1 ref={heading} className="text-large-title [overflow-wrap:anywhere]">
              <span
                className="[view-transition-class:habit-title]"
                style={
                  titleTransitionName ? { viewTransitionName: titleTransitionName } : undefined
                }
              >
                {title}
              </span>
            </h1>
            {children && <div className="mt-2 text-ink">{children}</div>}
          </div>
        ) : (
          <>
            <h1 ref={heading} className="large-title-collapse text-large-title">
              <span
                className="[view-transition-class:habit-title]"
                style={
                  titleTransitionName ? { viewTransitionName: titleTransitionName } : undefined
                }
              >
                {title}
              </span>
            </h1>
            {children && <div className="mt-2 text-ink-muted">{children}</div>}
          </>
        )}
        {sync && (
          <div className="mt-2 empty:hidden">
            <SyncProblems />
          </div>
        )}
      </header>
    </>
  );
}

/**
 * Two IntersectionObservers: one on a 1 px line at the very top (has anything scrolled under the
 * bar?) and one on the large title (has it gone under the bar?). Without IntersectionObserver
 * (old browsers, tests) the header just stays expanded.
 */
function useCollapsingHeader(
  top: RefObject<HTMLElement | null>,
  bar: RefObject<HTMLElement | null>,
  heading: RefObject<HTMLElement | null>,
) {
  const [scrolled, setScrolled] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const [line, title] = [top.current, heading.current];
    if (!line || !title) return;
    // The bar's height includes the status-bar area (safe-area-inset-top) on iPhones.
    const barHeight = Math.round(bar.current?.getBoundingClientRect().height ?? 44);

    // One callback can carry several entries for the same element, oldest first (e.g. the first
    // look at the top of the page, then the scroll position restored right after it): the last
    // one is how things are now.
    const onLine = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry) setScrolled(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    const onTitle = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry) setCollapsed(!entry.isIntersecting && entry.boundingClientRect.top < barHeight);
      },
      { rootMargin: `-${barHeight}px 0px 0px 0px` },
    );
    onLine.observe(line);
    onTitle.observe(title);
    return () => {
      onLine.disconnect();
      onTitle.disconnect();
    };
  }, [top, bar, heading]);

  return { scrolled, collapsed };
}
