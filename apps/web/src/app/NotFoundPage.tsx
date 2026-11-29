import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Link } from '../components/Link';
import { ScreenHeader } from '../components/ScreenHeader';

export function NotFoundPage() {
  return (
    <>
      <ScreenHeader title="Page not found">
        <p>This page doesn’t exist.</p>
      </ScreenHeader>
      <Link to="/" className="press font-medium text-brand underline-offset-4 hover:underline">
        Go to Today
      </Link>
    </>
  );
}

/** Last-resort screen when rendering a route throws. */
export function RouteErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : 'Something went wrong while showing this page.';

  return (
    <main className="mx-auto max-w-xl px-4 pb-16">
      <ScreenHeader title="Something went wrong">
        <p>{message}</p>
      </ScreenHeader>
      <a href="/" className="press font-medium text-brand underline-offset-4 hover:underline">
        Reload the app
      </a>
    </main>
  );
}
