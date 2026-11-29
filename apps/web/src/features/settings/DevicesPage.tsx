import type { Session } from '@habit/shared';
import { Link } from 'react-router';
import { useSessions, useSignOutDevice, useSignOutOtherDevices } from '../../api/account';
import { useOnline } from '../../api/online';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { PageHeader } from '../../components/PageHeader';
import { formatDate, formatTimeAgo } from '../../lib/format';
import { serverErrorMessage } from './form-errors';

const devices = (count: number) => `${count} ${count === 1 ? 'device' : 'devices'}`;

/** This device first, then the most recently used. */
const sortDevices = (sessions: Session[]) =>
  [...sessions].sort((a, b) => Number(b.current) - Number(a.current));

/** Settings → Devices summary card. */
export function DevicesSection() {
  const sessions = useSessions();
  return (
    <Card
      title="Devices"
      description="Each phone, tablet or computer you log in on."
      action={
        <Link
          to="/settings/devices"
          className="press rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-brand-soft"
        >
          Manage devices
        </Link>
      }
    >
      <p className="text-sm">
        {sessions.data
          ? `${devices(sessions.data.length)} logged in.`
          : sessions.isError
            ? 'Couldn’t load your devices.'
            : 'Loading…'}
      </p>
    </Card>
  );
}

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
      <PageHeader
        title="Devices"
        eyebrow={
          <Link to="/settings" className="press text-brand underline-offset-4 hover:underline">
            ← Settings
          </Link>
        }
      >
        <p>Where you’re logged in. Sign out any device you don’t use or don’t recognise.</p>
      </PageHeader>

      <div className="space-y-4">
        {failure && <Notice tone="error">{serverErrorMessage(failure)}</Notice>}
        {sessions.isError && !sessions.data && (
          <Notice tone="error">
            Couldn’t load your devices. {serverErrorMessage(sessions.error)}
          </Notice>
        )}

        <Card title={sessions.data ? `${devices(list.length)} logged in` : 'Logged-in devices'}>
          {!sessions.data ? (
            <p className="text-sm text-ink-muted">Loading…</p>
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
