import { ApiStatusIndicator } from '../../components/ApiStatusIndicator';
import { InstallCard } from '../../components/InstallCard';
import { ScreenHeader } from '../../components/ScreenHeader';
import { AccountSection } from './AccountSection';
import { BackupPanel } from './BackupPanel';
import { DeleteAccountSection } from './DeleteAccountSection';
import { NotificationsSection } from './NotificationsSection';
import { HapticsSwitch, PreferencesSection } from './PreferencesSection';

const BACK = { to: '/settings', label: 'Settings' };

/** `/settings/account`: profile, password, log out and deleting the account. */
export function AccountPage() {
  return (
    <>
      <ScreenHeader title="Account" back={BACK} sync />
      <div className="space-y-4">
        <AccountSection />
        <DeleteAccountSection />
      </div>
    </>
  );
}

/** `/settings/preferences`: week start, review day, time zone, theme and haptics. */
export function PreferencesPage() {
  return (
    <>
      <ScreenHeader title="Preferences" back={BACK} sync />
      <div className="space-y-4">
        <PreferencesSection />
        <HapticsSwitch />
      </div>
    </>
  );
}

/** `/settings/notifications`: push reminders on this device. */
export function NotificationsPage() {
  return (
    <>
      <ScreenHeader title="Reminders" back={BACK} />
      <NotificationsSection />
    </>
  );
}

/** `/settings/data`: export and import. */
export function DataPage() {
  return (
    <>
      <ScreenHeader title="Data" back={BACK} sync />
      <BackupPanel />
    </>
  );
}

/** `/settings/about`: what the app is, installing it, and whether the server is reachable. */
export function AboutPage() {
  return (
    <>
      <ScreenHeader title="About" back={BACK} />
      <div className="space-y-4">
        <InstallCard />
        <section className="rounded-card border border-line bg-surface p-5">
          <p className="text-sm text-ink-muted">
            A habit tracker built on the ideas in <em>Atomic Habits</em> by James Clear.
          </p>
          <div className="mt-4 border-t border-line pt-4">
            <h2 className="mb-2 text-sm font-medium text-ink-muted">System status</h2>
            <ApiStatusIndicator />
          </div>
        </section>
      </div>
    </>
  );
}
