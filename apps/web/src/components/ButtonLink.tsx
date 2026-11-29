import type { LinkProps } from 'react-router';
import { type ButtonVariant, buttonClasses } from './button-styles';
import { Link } from './Link';

/** A link that looks like a button (navigation, not an action). */
export function ButtonLink({
  variant = 'primary',
  className = '',
  ...props
}: LinkProps & { variant?: ButtonVariant }) {
  return <Link className={`${buttonClasses(variant)} ${className}`} {...props} />;
}
