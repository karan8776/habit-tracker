export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-strong',
  secondary: 'border border-line bg-surface text-ink hover:bg-surface-muted',
  danger: 'bg-danger text-on-brand hover:opacity-90',
  ghost: 'text-brand hover:bg-brand-soft',
};

/** Classes shared by <Button> and <ButtonLink>. Tap target ≥ 44 px (UX §5). */
export const buttonClasses = (variant: ButtonVariant = 'primary') =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${VARIANTS[variant]}`;
