import { ComingSoon } from '../../components/ComingSoon';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';

const formatToday = () =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(),
  );

export function TodayPage() {
  return (
    <>
      <PageHeader title="Today" eyebrow={formatToday()} aside={<SyncStatus />}>
        <blockquote className="italic">
          “Every action you take is a vote for the type of person you wish to become.”
        </blockquote>
      </PageHeader>

      <ComingSoon phase={3} title="Your habits for today">
        <p>
          The habits due today will appear here, each with its cue: the time, the place and the
          habit it follows.
        </p>
        <p>
          One tap to check in. Log the <strong>2-minute version</strong> on hard days. Missed one?
          You will see a gentle <strong>never miss twice</strong> reminder the next day.
        </p>
      </ComingSoon>
    </>
  );
}
