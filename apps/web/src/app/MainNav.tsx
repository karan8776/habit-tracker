import type { CSSProperties, MouseEvent } from 'react';
import { useLocation } from 'react-router';
import { Link } from '../components/Link';
import { NAV_ITEMS, type NavItem } from './navigation';
import { useScreen } from './page-transitions';

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Tapping the tab you're already on: at its first screen, scroll back to the top (as native apps
 * do); deeper in the tab (a habit's page), go back to its first screen.
 */
function useTabClick(item: NavItem) {
  const { pathname } = useLocation();
  return (event: MouseEvent) => {
    if (pathname !== item.to) return;
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };
}

interface TabProps {
  item: NavItem;
  active: boolean;
}

function BarTab({ item, active }: TabProps) {
  const onClick = useTabClick(item);
  const Icon = active ? item.ActiveIcon : item.Icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={`press relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${
        active ? 'font-semibold text-ink' : 'font-medium text-ink-muted'
      }`}
    >
      <span className="grid h-8 w-16 place-items-center">
        <Icon className={`size-6 ${active ? 'text-brand-strong' : ''}`} />
      </span>
      {item.label}
    </Link>
  );
}

function SidebarTab({ item, active }: TabProps) {
  const onClick = useTabClick(item);
  const Icon = active ? item.ActiveIcon : item.Icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={`press flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
        active
          ? 'bg-brand-soft text-brand-strong'
          : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
      }`}
    >
      <Icon className="size-5" />
      {item.label}
    </Link>
  );
}

/**
 * The bottom tab bar on phones (docs/08-mobile-app-experience.md §4.1), within thumb reach. The
 * active tab has a filled icon on a pill, and the pill slides to the tab you tap. It's one layer
 * laid out like the tabs and moved with a CSS transform: no animation library in the first
 * screen's JavaScript, and it works before Motion has loaded. During a page transition the bar
 * stays where it is while the screen above it moves (`view-transition-name: tab-bar`).
 */
export function TabBar() {
  const active = useScreen().tab;
  const index = NAV_ITEMS.findIndex((item) => item.tab === active);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl select-none [view-transition-name:tab-bar] md:hidden"
    >
      <div className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-4">
          <div
            style={{ '--tab': Math.max(index, 0) } as CSSProperties}
            className={`flex min-h-16 translate-x-[calc(var(--tab)*100%)] flex-col items-center justify-center gap-1 text-xs motion-safe:transition-transform motion-safe:duration-(--duration-base) motion-safe:ease-standard ${
              index < 0 ? 'opacity-0' : ''
            }`}
          >
            <span className="h-8 w-16 rounded-full bg-brand-soft" />
            <span className="invisible">&nbsp;</span>
          </div>
        </div>
        <ul className="relative grid grid-cols-4">
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <BarTab item={item} active={item.tab === active} />
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

/** The same tabs in the sidebar, from the md breakpoint up. */
export function SidebarNav() {
  const active = useScreen().tab;
  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => (
          <li key={item.to}>
            <SidebarTab item={item} active={item.tab === active} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
