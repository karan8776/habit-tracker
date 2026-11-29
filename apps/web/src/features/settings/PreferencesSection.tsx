import { THEMES, type Theme, type UpdateSettingsRequest, type Weekday } from '@habit/shared';
import { useMemo } from 'react';
import { useSettings, useUpdateSettings } from '../../api/account';
import { deviceTimeZone } from '../../api/auth';
import { Card } from '../../components/Card';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { Notice } from '../../components/Notice';
import { SelectField } from '../../components/SelectField';
import { weekdayNames } from '../../lib/format';

const WEEK_STARTS = [
  { value: 1, label: 'Monday' },
  { value: 0, label: 'Sunday' },
] as const;

const THEME_LABELS: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };
const THEME_OPTIONS = THEMES.map((value) => ({ value, label: THEME_LABELS[value] }));

/**
 * Week start, review day, time zone and theme. Each change saves straight away through the
 * outbox, so it works offline and reaches the other devices when they next refresh.
 */
export function PreferencesSection() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const days = useMemo(() => weekdayNames(), []);
  const deviceZone = useMemo(() => deviceTimeZone(), []);
  const timeZones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);

  const save = (changes: UpdateSettingsRequest) => {
    update(changes).catch((error: unknown) => console.warn('Could not queue the change', error));
  };

  const data = settings.data;
  const zones =
    data && !timeZones.includes(data.timezone) ? [data.timezone, ...timeZones] : timeZones;

  return (
    <Card title="Preferences" description="Saved to your account and synced to all your devices.">
      {!data ? (
        settings.isError ? (
          <Notice tone="error">
            Couldn’t load your preferences.{' '}
            <button
              type="button"
              onClick={() => void settings.refetch()}
              className="press font-medium text-brand underline underline-offset-4"
            >
              Try again
            </button>
          </Notice>
        ) : (
          <p className="text-sm text-ink-muted">Loading your preferences…</p>
        )
      ) : (
        <div className="grid gap-6">
          <ChoiceGroup
            legend="Week starts on"
            value={data.weekStartsOn}
            options={WEEK_STARTS}
            onChange={(weekStartsOn) => save({ weekStartsOn })}
          />
          <SelectField
            label="Weekly review day"
            value={data.reviewDay}
            onChange={(event) => save({ reviewDay: Number(event.target.value) as Weekday })}
            hint="The day your weekly review is ready."
          >
            {days.map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Time zone"
            value={data.timezone}
            onChange={(event) => save({ timezone: event.target.value })}
            hint={
              data.timezone === deviceZone ? (
                'Same as this device. Used for reminders and review prompts.'
              ) : (
                <button
                  type="button"
                  onClick={() => save({ timezone: deviceZone })}
                  className="press font-medium text-brand underline underline-offset-4"
                >
                  Use this device’s time zone ({deviceZone})
                </button>
              )
            }
          >
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </SelectField>
          <ChoiceGroup
            legend="Theme"
            value={data.theme}
            options={THEME_OPTIONS}
            onChange={(theme) => save({ theme })}
          />
        </div>
      )}
    </Card>
  );
}
