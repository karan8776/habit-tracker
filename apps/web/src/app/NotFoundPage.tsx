import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { PageHeader } from '../components/PageHeader';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found">
        <p>This page doesn’t exist.</p>
      </PageHeader>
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
    <main className="mx-auto max-w-xl px-4 py-16">
      <PageHeader title="Something went wrong">
        <p>{message}</p>
      </PageHeader>
      <a href="/" className="press font-medium text-brand underline-offset-4 hover:underline">
        Reload the app
      </a>
    </main>
  );
}
