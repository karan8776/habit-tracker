import { ScreenHeader } from '../../components/ScreenHeader';
import { ReviewHome } from './ReviewHome';

export function ReviewPage() {
  return (
    <>
      <ScreenHeader title="Weekly review">
        <p>Ten minutes a week to keep improving the system.</p>
      </ScreenHeader>
      <ReviewHome />
    </>
  );
}
