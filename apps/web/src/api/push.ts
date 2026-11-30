import {
  type PushConfigResponse,
  PushConfigResponseSchema,
  type PushSubscriptionRequest,
  PushSubscriptionResponseSchema,
} from '@habit/shared';
import { useQuery } from '@tanstack/react-query';
import { apiRequest, NoContentSchema } from './client';
import { queryKeys } from './query-keys';

/** Whether the server can send reminders, and the VAPID key to subscribe with. Online only. */
export function usePushConfig() {
  return useQuery<PushConfigResponse>({
    queryKey: queryKeys.pushConfig,
    queryFn: ({ signal }) => apiRequest('/push/config', PushConfigResponseSchema, { signal }),
    staleTime: 5 * 60_000,
  });
}

/** Saves this browser's subscription (idempotent: the same browser always gets the same id). */
export async function registerPushSubscription(body: PushSubscriptionRequest): Promise<string> {
  const { id } = await apiRequest('/push/subscriptions', PushSubscriptionResponseSchema, {
    method: 'POST',
    json: body,
  });
  return id;
}

export async function removePushSubscription(id: string): Promise<void> {
  await apiRequest(`/push/subscriptions/${id}`, NoContentSchema, { method: 'DELETE' });
}
