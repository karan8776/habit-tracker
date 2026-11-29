import { ComingSoon } from '../../components/ComingSoon';
import { ScreenHeader } from '../../components/ScreenHeader';

export function ReviewPage() {
  return (
    <>
      <ScreenHeader title="Weekly review">
        <p>Ten minutes a week to keep improving the system.</p>
      </ScreenHeader>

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
