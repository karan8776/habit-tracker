import { ApiStatusIndicator } from '../../components/ApiStatusIndicator';
import { Card } from '../../components/Card';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';
import { AccountSection } from './AccountSection';
import { DeleteAccountSection } from './DeleteAccountSection';
import { DevicesSection } from './DevicesPage';
import { PreferencesSection } from './PreferencesSection';

/** Account, preferences, devices and data (docs/04-ux-and-navigation.md §2.7). */
export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" aside={<SyncStatus />} />

      <div className="space-y-4">
        <AccountSection />
        <PreferencesSection />
        <DevicesSection />

        <Card title="Your data" description="Export and import arrive with the tracker (Phase 3).">
          <p className="text-sm text-ink-muted">
            Your data lives in your account and syncs to every device you log in on.
          </p>
        </Card>

        <DeleteAccountSection />

        <Card title="About">
          <p className="text-sm text-ink-muted">
            A habit tracker built on the ideas in <em>Atomic Habits</em> by James Clear.
          </p>
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-sm font-medium text-ink-muted">System status</h3>
            <ApiStatusIndicator />
          </div>
        </Card>
      </div>
    </>
  );
}
