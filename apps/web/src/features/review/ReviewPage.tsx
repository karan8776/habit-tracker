import { ComingSoon } from '../../components/ComingSoon';
import { PageHeader } from '../../components/PageHeader';

export function ReviewPage() {
  return (
    <>
      <PageHeader title="Weekly review">
        <p>Ten minutes a week to keep improving the system.</p>
      </PageHeader>

      <ComingSoon phase={5} title="Your weekly review">
        <p>
          A scoreboard filled in for you, a few short reflection prompts, and one decision for each
          habit: keep it, level it up, scale it down or redesign it.
        </p>
        <p>You finish with one focus for next week.</p>
      </ComingSoon>
    </>
  );
}
