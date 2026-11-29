import { habitCardText, habitStats, type LocalDate, type Weekday } from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabit, useHabits, useIdentities } from '../../api/designer';
import { useHabitPlans, useSlipUps } from '../../api/slip-ups';
import { useEntries } from '../../api/tracker';
import { ActionSheet } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { ArchiveIcon } from '../../components/icons';
import { Link } from '../../components/Link';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useToday } from '../../lib/useToday';
import { ObstaclePlanList } from '../slip-ups/ObstaclePlanList';
import { SlipPatternsCard } from '../slip-ups/SlipPatternsCard';
import { SlipUpLog } from '../slip-ups/SlipUpLog';
import { SlipUpSheet } from '../slip-ups/SlipUpSheet';
import { CheckInSheet } from '../tracker/CheckInSheet';
import { Heatmap } from '../tracker/Heatmap';
import { StatsGrid } from '../tracker/StatsGrid';
import { useCheckIn } from '../tracker/useCheckIn';
import { HabitCard } from './HabitCard';
import { usePageTitleTransition } from './habit-transition';
import { LoadState } from './LoadState';

const SAVED_MESSAGES: Record<string, string> = {
  created: 'Habit saved. It syncs to your other devices.',
  updated: 'Changes saved. Past days keep the schedule they had.',
  unchanged: 'Nothing changed.',
};

const STATUS_TEXT = {
  active: 'Active',
  paused: 'Paused: no days are due, so no misses build up',
  archived: 'Archived: hidden from Today, history kept',
} as const;

/**
 * `/habits/:id` (docs/04-ux-and-navigation.md §2.4): status actions, the stats, a 12-week heatmap
 * (tap a day to edit or back-fill it), the Habit Card, the if-then plans and the slip-up log.
 */
export function HabitDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const habit = useHabit(id);
  const habits = useHabits();
  const identities = useIdentities();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const actions = useDesignerActions();
  const entries = useEntries();
  const today = useToday();
  const checkIn = useCheckIn();
  const plans = useHabitPlans(id);
  const slipUps = useSlipUps();
  // Each opening of a sheet has its own key, so one reopened while the last is still sliding
  // away starts fresh.
  const [editing, setEditing] = useState<{ date: LocalDate; key: string } | null>(null);
  const [slip, setSlip] = useState<{ date: LocalDate; key: string } | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const editDay = (date: LocalDate) => setEditing({ date, key: crypto.randomUUID() });
  const logSlip = (date: LocalDate) => setSlip({ date, key: crypto.randomUUID() });
  const saved = (location.state as { saved?: string } | null)?.saved;
  const loaded = Boolean(habit.data);
  const titleTransition = usePageTitleTransition(id);

  // "Add an if-then plan" (the restart-small card) links to #plans.
  useEffect(() => {
    if (loaded && location.hash === '#plans') {
      document.getElementById('plans')?.scrollIntoView?.({ block: 'start' });
    }
  }, [loaded, location.hash]);

  const back = { to: '/habits', label: 'Habits' };

  if (!habits.data) {
    return (
      <>
        <ScreenHeader title="Habit" back={back} />
        <LoadState error={habits.error} onRetry={() => void habits.refetch()} />
      </>
    );
  }

  const data = habit.data;
  if (!data) {
    return (
      <>
        <ScreenHeader title="Habit not found" back={back} />
        <Notice tone="info">This habit doesn’t exist, or belongs to another account.</Notice>
      </>
    );
  }

  const identity = identities.data?.find((item) => item.id === data.identityId);
  const stackedAfter = habits.data.find(
    (h) => h.id === data.design.obvious.habitStack?.afterHabitId && h.status !== 'archived',
  );
  const card = habitCardText(data, {
    identityStatement: identity?.statement,
    stackedAfterName: stackedAfter?.name,
    weekStartsOn,
    plans: plans.data ?? [],
  });
  const habitSlips = slipUps.data?.filter((slip) => slip.habitId === data.id);

  return (
    <>
      <ScreenHeader title={data.name} back={back} sync titleTransitionName={titleTransition}>
        <p>
          {data.kind === 'build' ? 'Habit to build' : 'Habit to break'}
          {data.kind === 'build' && ` · Level ${data.level}`} · {STATUS_TEXT[data.status]}
        </p>
        {identity && (
          <p className="mt-1 text-sm">
            Votes for{' '}
            <Link
              to={`/identities/${identity.id}`}
              className="press font-medium text-brand underline-offset-4 hover:underline"
            >
              {identity.statement}
            </Link>
          </p>
        )}
      </ScreenHeader>

      <div className="space-y-6">
        {saved && SAVED_MESSAGES[saved] && <Notice tone="success">{SAVED_MESSAGES[saved]}</Notice>}

        <div className="flex flex-wrap gap-2">
          {data.status !== 'archived' && (
            <ButtonLink to={`/habits/${data.id}/edit`}>Edit design</ButtonLink>
          )}
          {data.status === 'active' && (
            <Button variant="secondary" onClick={() => actions.habitAction(data, 'pause')}>
              Pause
            </Button>
          )}
          {data.status === 'paused' && (
            <Button variant="secondary" onClick={() => actions.habitAction(data, 'resume')}>
              Resume
            </Button>
          )}
          {data.status === 'archived' ? (
            <Button onClick={() => actions.habitAction(data, 'restore')}>Restore</Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmArchive(true)}>
              Archive
            </Button>
          )}
        </div>

        {entries.data ? (
          <>
            <Card title="Progress">
              <StatsGrid
                stats={habitStats(data, entries.data, { today, weekStartsOn })}
                identity={identity?.statement}
              />
            </Card>
            <Card
              title="Last 12 weeks"
              description={
                data.status === 'archived'
                  ? 'Restore the habit to edit its days.'
                  : 'Tap a day to change it, or to log one you forgot.'
              }
            >
              <Heatmap
                habit={data}
                entries={entries.data}
                today={today}
                weekStartsOn={weekStartsOn}
                onSelectDay={data.status === 'archived' ? undefined : editDay}
              />
              {!entries.data.some((entry) => entry.habitId === data.id) && (
                <p className="mt-4 text-sm text-ink-muted">
                  Habits often look like they’re doing nothing, then compound. Keep going: this is
                  the Plateau of Latent Potential.
                </p>
              )}
            </Card>
          </>
        ) : (
          <LoadState error={entries.error} onRetry={() => void entries.refetch()} />
        )}

        <HabitCard card={card} color={data.color} />

        <div id="plans" className="scroll-mt-4">
          <Card
            title="If-then plans"
            description="Plan for obstacles before they happen: “If X, then I will Y.”"
          >
            <ObstaclePlanList habit={data} />
          </Card>
        </div>

        <Card
          title="Slip-ups"
          description="Facts, not blame. Every slip ends with a next step."
          action={
            data.status !== 'archived' && (
              <Button variant="secondary" onClick={() => logSlip(today)}>
                Log a slip-up
              </Button>
            )
          }
        >
          {!habitSlips ? (
            <LoadState error={slipUps.error} onRetry={() => void slipUps.refetch()} />
          ) : habitSlips.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No slip-ups logged. When one happens, log it here or with “I slipped” on Today. The
              first mistake is never the one that ruins you: never miss twice.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              <SlipPatternsCard kind={data.kind} slipUps={habitSlips} />
              <SlipUpLog habit={data} slipUps={habitSlips} plans={plans.data ?? []} />
            </div>
          )}
        </Card>
      </div>

      <AnimatePresence>
        {editing && (
          <CheckInSheet
            key={editing.key}
            habit={data}
            date={editing.date}
            today={today}
            entry={entries.data?.find((e) => e.habitId === data.id && e.date === editing.date)}
            onSubmit={(request) => checkIn(data, editing.date, request)}
            onClose={() => setEditing(null)}
            onSlipped={() => logSlip(editing.date)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {slip && (
          <SlipUpSheet
            key={slip.key}
            habit={data}
            date={slip.date}
            today={today}
            onClose={() => setSlip(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmArchive && (
          <ActionSheet
            key="archive"
            title={`Archive “${data.name}”?`}
            description="It leaves Today, and its history is kept. You can restore it any time."
            actions={[
              {
                label: 'Archive habit',
                icon: <ArchiveIcon />,
                onSelect: () => {
                  actions.habitAction(data, 'archive');
                  setConfirmArchive(false);
                },
              },
            ]}
            onClose={() => setConfirmArchive(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
