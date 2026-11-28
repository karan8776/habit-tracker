import { ApiStatusIndicator } from '../../components/ApiStatusIndicator';
import { ComingSoon } from '../../components/ComingSoon';
import { PageHeader } from '../../components/PageHeader';

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />

      <div className="space-y-4">
        <ComingSoon phase={1} title="Account, devices and preferences">
          <p>
            Sign in on your phone and your laptop and see the same habits on both. Manage logged-in
            devices, choose when your week starts and when to review it.
          </p>
        </ComingSoon>

        <section
          aria-labelledby="about-heading"
          className="rounded-2xl border border-line bg-surface p-5 md:p-6"
        >
          <h2 id="about-heading" className="text-lg font-semibold">
            About
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            A habit tracker built on the ideas in <em>Atomic Habits</em> by James Clear.
          </p>
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-sm font-medium text-ink-muted">System status</h3>
            <ApiStatusIndicator />
          </div>
        </section>
      </div>
    </>
  );
}
