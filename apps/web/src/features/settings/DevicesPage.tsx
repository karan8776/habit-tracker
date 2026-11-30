import type { Session } from '@habit/shared';
import { useSessions, useSignOutDevice, useSignOutOtherDevices } from '../../api/account';
import { useOnline } from '../../api/online';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { Skeleton } from '../../components/Skeleton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { formatDate, formatTimeAgo } from '../../lib/format';
import { serverErrorMessage } from './form-errors';

const devices = (count: number) => `${count} ${count === 1 ? 'device' : 'devices'}`;

/** This device first, then the most recently used. */
const sortDevices = (sessions: Session[]) =>
  [...sessions].sort((a, b) => Number(b.current) - Number(a.current));

/** `/settings/devices`: every logged-in device, with sign-out for each (UX §2.7). */
export function DevicesPage() {
  const sessions = useSessions();
  const signOut = useSignOutDevice();
  const signOutOthers = useSignOutOtherDevices();
  const online = useOnline();
  const list = sessions.data ? sortDevices(sessions.data) : [];
  const others = list.filter((session) => !session.current).length;
  const failure = signOut.error ?? signOutOthers.error;

  return (
    <>
      <ScreenHeader title="Devices" back={{ to: '/settings', label: 'Settings' }}>
        <p>Where you’re logged in. Sign out any device you don’t use or don’t recognise.</p>
      </ScreenHeader>

      <div className="space-y-4">
        {failure && <Notice tone="error">{serverErrorMessage(failure)}</Notice>}
        {sessions.isError && !sessions.data && (
          <Notice tone="error">
            Couldn’t load your devices. {serverErrorMessage(sessions.error)}
          </Notice>
        )}

        <Card title={sessions.data ? `${devices(list.length)} logged in` : 'Logged-in devices'}>
          {!sessions.data ? (
            <div role="status" aria-label="Loading your devices" className="grid gap-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <ul aria-label="Logged-in devices" className="divide-y divide-line">
              {list.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {session.deviceName ?? 'Unknown device'}
                      {session.current && (
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-strong">
                          This device
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-ink-muted">
                      Last used {formatTimeAgo(session.lastUsedAt)} · Logged in{' '}
                      {formatDate(session.createdAt)}
                    </p>
                  </div>
                  {!session.current && (
                    <Button
                      variant="secondary"
                      disabled={!online}
                      busy={signOut.isPending && signOut.variables === session.id}
                      onClick={() => signOut.mutate(session.id)}
                      aria-label={`Sign out ${session.deviceName ?? 'unknown device'} (last used ${formatTimeAgo(session.lastUsedAt)})`}
                    >
                      Sign out
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {others > 0 && (
          <Button
            variant="secondary"
            disabled={!online}
            busy={signOutOthers.isPending}
            onClick={() => signOutOthers.mutate()}
          >
            Sign out all other devices
          </Button>
        )}
        {!online && <p className="text-sm text-ink-muted">Available when online</p>}
      </div>
    </>
  );
}
