import type { SVGProps } from 'react';

type Props = SVGProps<SVGSVGElement>;

/**
 * Small illustrations for empty states (docs/08-mobile-app-experience.md §4.10): flat shapes in
 * the brand colours, so they follow the light and dark theme. Decorative: the words beside them
 * say everything.
 */
function Art({ children, ...props }: Props) {
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="size-24"
      {...props}
    >
      {children}
    </svg>
  );
}

/** A seedling: nothing planted yet. */
export const SproutArt = (props: Props) => (
  <Art {...props}>
    <circle cx="48" cy="48" r="40" className="fill-brand-soft" />
    <path d="M30 70h36l-4 12H34z" className="fill-brand" opacity="0.85" />
    <path d="M48 70V44" className="stroke-brand-strong" strokeWidth="4" strokeLinecap="round" />
    <path d="M48 52c0-10-8-16-20-14 0 10 8 16 20 14z" className="fill-brand" />
    <path d="M48 44c0-12 8-18 20-17 0 11-8 18-20 17z" className="fill-brand-strong" />
  </Art>
);

/** A moon and stars: a quiet day. */
export const MoonArt = (props: Props) => (
  <Art {...props}>
    <circle cx="48" cy="48" r="40" className="fill-brand-soft" />
    <path d="M58 24a24 24 0 1 0 14 40 20 20 0 0 1-14-40z" className="fill-brand" />
    <path
      d="M72 26l1.8 4.2L78 32l-4.2 1.8L72 38l-1.8-4.2L66 32l4.2-1.8z"
      className="fill-brand-strong"
    />
    <circle cx="26" cy="30" r="2" className="fill-brand-strong" />
  </Art>
);

/** An empty tray: nothing matches. */
export const TrayArt = (props: Props) => (
  <Art {...props}>
    <circle cx="48" cy="48" r="40" className="fill-brand-soft" />
    <path
      d="M24 50l8-16h32l8 16v16a4 4 0 0 1-4 4H28a4 4 0 0 1-4-4z"
      className="fill-surface stroke-brand-strong"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <path
      d="M24 50h16a8 8 0 0 0 16 0h16"
      className="stroke-brand-strong"
      strokeWidth="3"
      strokeLinejoin="round"
    />
  </Art>
);
