import { ChevronRightIcon } from '../../components/icons';
import { Link } from '../../components/Link';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ReviewHome } from './ReviewHome';

export function ReviewPage() {
  return (
    <>
      <ScreenHeader title="Weekly review">
        <p>Ten minutes a week to keep improving the system.</p>
      </ScreenHeader>
      <ReviewHome />
      <Link
        to="/review/periodic"
        className="press mt-4 flex min-h-11 items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 hover:bg-surface-muted"
      >
        <span>
          <span className="block font-medium">Monthly &amp; annual review</span>
          <span className="block text-sm text-ink-muted">
            Zoom out: trends, and whether your actions match who you want to be.
          </span>
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-ink-muted" />
      </Link>
    </>
  );
}
