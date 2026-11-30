import { THEMES } from '@habit/shared';
import { useProfile, useSessions, useSettings } from '../../api/account';
import { useCurrentAccount } from '../../app/auth/auth-context';
import { InstallCard } from '../../components/InstallCard';
import { ListGroup, ListRow } from '../../components/ListGroup';
import { ScreenHeader } from '../../components/ScreenHeader';
import {
  BellIcon,
  DataIcon,
  DevicesIcon,
  IdentityIcon,
  InfoIcon,
  PreferencesIcon,
} from '../../components/icons';

const THEME_LABELS = { system: 'System', light: 'Light', dark: 'Dark' } as const;

/**
 * Settings as an inset grouped list (docs/08-mobile-app-experience.md §4.8): every setting is
 * one row, then one sub-page, away (docs/04-ux-and-navigation.md §2.7).
 */
export function SettingsPage() {
  const remembered = useCurrentAccount();
  const profile = useProfile();
  const user = profile.data ?? remembered;
  const settings = useSettings();
  const sessions = useSessions();
  const theme = settings.data && THEMES.includes(settings.data.theme) ? settings.data.theme : null;

  return (
    <>
      <ScreenHeader title="Settings" sync />

      <div className="space-y-6">
        <InstallCard />

        <ListGroup label="Settings">
          <ListRow
            to="/settings/account"
            icon={<IdentityIcon className="size-6" />}
            label="Account"
            value={user.name ?? user.email}
          />
          <ListRow
            to="/settings/devices"
            icon={<DevicesIcon className="size-6" />}
            label="Devices"
            value={sessions.data && `${sessions.data.length}`}
          />
          <ListRow
            to="/settings/preferences"
            icon={<PreferencesIcon className="size-6" />}
            label="Preferences"
            value={theme && THEME_LABELS[theme]}
          />
          <ListRow
            to="/settings/notifications"
            icon={<BellIcon className="size-6" />}
            label="Reminders"
          />
          <ListRow
            to="/settings/data"
            icon={<DataIcon className="size-6" />}
            label="Data"
            value="Export · Import"
          />
        </ListGroup>

        <ListGroup label="About">
          <ListRow to="/settings/about" icon={<InfoIcon className="size-6" />} label="About" />
        </ListGroup>
      </div>
    </>
  );
}
