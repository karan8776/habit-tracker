import { type Settings, SettingsSchema, type UpdateSettingsRequest } from '@habit/shared';
import { apiRequest } from '../client';
import { queryKeys } from '../query-keys';
import type { OutboxOperation } from './outbox';

/**
 * Every kind of change that goes through the outbox (works offline, survives restarts).
 * Later phases add check-ins, habits… here. Kinds are stored on the device: never rename one.
 */
export const OutboxKind = {
  UpdateSettings: 'settings.update',
} as const;

const updateSettings: OutboxOperation<UpdateSettingsRequest, Settings> = {
  label: 'Preferences',
  send: (changes) => apiRequest('/me/settings', SettingsSchema, { method: 'PATCH', json: changes }),
  optimistic: {
    queryKey: queryKeys.settings,
    apply: (settings, changes) => ({ ...settings, ...changes }),
  },
};

export const outboxOperations = {
  [OutboxKind.UpdateSettings]: updateSettings,
};
