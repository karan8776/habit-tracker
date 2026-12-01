import { habitCardText, habitStats, type LocalDate, type Weekday } from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useId, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabit, useHabits, useIdentities } from '../../api/designer';
import { useContracts } from '../../api/contracts';
import { useHabitPlans, useSlipUps } from '../../api/slip-ups';
import { useEntries } from '../../api/tracker';
import { ActionSheet, type SheetAction } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import {
  ArchiveIcon,
  ChevronRightIcon,
  IdentityIcon,
  MoreIcon,
  NoteIcon,
  PauseIcon,
  PlayIcon,
  RestoreIcon,
} from '../../components/icons';
import { Link } from '../../components/Link';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SegmentedTabs, SegmentPanel } from '../../components/SegmentedControl';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { useToday } from '../../lib/useToday';
import { ObstaclePlanList } from '../slip-ups/ObstaclePlanList';
import { SlipPatternsCard } from '../slip-ups/SlipPatternsCard';
import { SlipUpLog } from '../slip-ups/SlipUpLog';
import { SlipUpSheet } from '../slip-ups/SlipUpSheet';
import { CheckInSheet } from '../tracker/CheckInSheet';
import { PLATEAU_OF_LATENT_POTENTIAL } from '../../lib/educational-copy';
import { Heatmap } from '../tracker/Heatmap';
import { StatTiles } from '../tracker/StatTiles';
import { useCheckIn } from '../tracker/useCheckIn';
import { WeekSheet } from '../tracker/WeekSheet';
import { HabitCard } from './HabitCard';
import {
  HABIT_SECTIONS,
  type HabitSection,
  SECTION_LABELS,
  sectionHash,
  sectionOf,
} from './habit-sections';
import { usePageTransition } from './habit-transition';
import { LoadState } from './LoadState';

const SAVED_MESSAGES: Record<string, string> = {
  created: 'Habit saved. It syncs to your other devices.',
  updated: 'Changes saved. Past days keep the schedule they had.',
  unchanged: 'Nothing changed.',
};

const STATUS_SHORT = { active: 'Active', paused: 'Paused', archived: 'Archived' } as const;

const STATUS_TEXT = {
  paused: 'Paused: no days are due, so no misses build up.',
  archived: 'Archived: hidden from Today, history kept.',
} as const;

/** Each opening of a sheet gets its own key, so one reopened while the last leaves is new. */
const sheetKey = () => crypto.randomUUID();

/**
 * `/habits/:id` (docs/04-ux-and-navigation.md §2.4, docs/08-mobile-app-experience.md §4.5): a
 * hero in the habit's colour (its card on Today or Habits grows into it), the identity it votes
 * for, and ⋯ for Edit design · Pause / Resume · Archive / Restore. Below, four sections as a
 * segmented control, each with its own hash (`#plans` opens Plans): **Progress** (the numbers,
 * then 12 weeks: tap a week to edit or back-fill its days), **Design** (the Habit Card), **Plans**
 * (if-then plans) and **Slip-ups** (patterns and the log).
 */
export function HabitDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useAppNavigate();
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
  const transition = usePageTransition(id);
  const tabsId = useId();
  const tabs = useRef<HTMLDivElement>(null);

  // The section follows the URL's hash (a link to #plans, back and forward), and switches at
  // once when chosen here (the URL follows).
  const [section, setSection] = useState(() => sectionOf(location.hash));
  const [hash, setHash] = useState(location.hash);
  if (hash !== location.hash) {
    setHash(location.hash);
    setSection(sectionOf(location.hash));
  }
  // Progress's numbers and days come in once, on the first view of the page.
  const [progressSeen, setProgressSeen] = useState(false);

  // Each opening of a sheet has its own key, so one reopened while the last is still sliding
  // away starts fresh.
  const [menu, setMenu] = useState<string | null>(null);
  const [week, setWeek] = useState<{ start: LocalDate; key: string } | null>(null);
  const [editing, setEditing] = useState<{ date: LocalDate; key: string } | null>(null);
  const [slip, setSlip] = useState<{ date: LocalDate; key: string } | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<string | null>(null);
  const editDay = (date: LocalDate) => setEditing({ date, key: sheetKey() });
  const logSlip = (date: LocalDate) => setSlip({ date, key: sheetKey() });
  const saved = (location.state as { saved?: string } | null)?.saved;

  const showSection = (next: HabitSection) => {
    if (next === section) return;
    if (section === 'progress') setProgressSeen(true);
    setSection(next);
    // The same history entry (back leaves the page), the same scroll position, no transition.
    void navigate(
      { hash: sectionHash(next) },
      {
        replace: true,
        preventScrollReset: true,
        viewTransition: false,
        state: location.state as unknown,
      },
    );
    // Scrolled down past the tabs: bring them back under the top bar, with the new section.
    requestAnimationFrame(() => {
      const node = tabs.current;
      if (!node) return;
      const barBottom = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      if (node.getBoundingClientRect().top < (Number.isNaN(barBottom) ? 0 : barBottom)) {
        node.scrollIntoView?.({ block: 'start' });
      }
    });
  };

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

  const archived = data.status === 'archived';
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
  const habitSlips = slipUps.data?.filter((item) => item.habitId === data.id);
  const tabId = (value: HabitSection) => `${tabsId}-${value}`;

  const menuActions: SheetAction[] = [
    ...(archived
      ? []
      : [
          {
            label: 'Edit design',
            detail: 'The Four Laws, schedule and target',
            icon: <NoteIcon />,
            to: `/habits/${data.id}/edit`,
            onSelect: () => setMenu(null),
          },
        ]),
    ...(data.status === 'active'
      ? [
          {
            label: 'Pause',
            detail: 'No days are due while it’s paused, so no misses build up',
            icon: <PauseIcon />,
            onSelect: () => {
              actions.habitAction(data, 'pause');
              setMenu(null);
            },
          },
        ]
      : []),
    ...(data.status === 'paused'
      ? [
          {
            label: 'Resume',
            detail: 'Due again from today',
            icon: <PlayIcon />,
            onSelect: () => {
              actions.habitAction(data, 'resume');
              setMenu(null);
            },
          },
        ]
      : []),
    archived
      ? {
          label: 'Restore',
          detail: 'Back on Today, with its history',
          icon: <RestoreIcon />,
          onSelect: () => {
            actions.habitAction(data, 'restore');
            setMenu(null);
          },
        }
      : {
          label: 'Archive',
          detail: 'Hide it from Today and keep its history',
          icon: <ArchiveIcon />,
          onSelect: () => {
            // One sheet slides away as the confirmation comes up.
            setMenu(null);
            setConfirmArchive(sheetKey());
          },
        },
  ];

  return (
    <>
      <ScreenHeader
        title={data.name}
        back={back}
        sync
        titleTransitionName={transition.title}
        hero={{
          tint: `var(--habit-${data.color})`,
          icon: data.icon ?? (
            <span
              className={`block size-5 rounded-full ${HABIT_COLOR_CLASSES[data.color].swatch}`}
            />
          ),
          transitionName: transition.card,
          iconTransitionName: transition.icon,
        }}
        actions={
          <button
            type="button"
            aria-label={`More options for ${data.name}`}
            aria-haspopup="dialog"
            onClick={() => setMenu(sheetKey())}
            className="press grid size-11 place-items-center rounded-full text-brand hover:bg-brand-soft"
          >
            <MoreIcon className="size-6" />
          </button>
        }
      >
        <div className="flex flex-col items-start gap-2">
          {identity && (
            <Link
              to={`/identities/${identity.id}`}
              className="press -ml-1 inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-surface/75 py-1 pr-2 pl-3 text-sm font-medium shadow-raised hover:bg-surface"
            >
              <IdentityIcon aria-hidden="true" className="size-4 shrink-0 text-brand" />
              <span className="truncate">{identity.statement}</span>
              <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            </Link>
          )}
          <p className="text-sm text-ink/75">
            {data.kind === 'build' ? 'Habit to build' : 'Habit to break'}
            {data.kind === 'build' && ` · Level ${data.level}`} · {STATUS_SHORT[data.status]}
          </p>
        </div>
      </ScreenHeader>

      <div className="space-y-4">
        {data.status !== 'active' && (
          <div className="flex items-center gap-3 rounded-card border border-line bg-surface py-2 pr-2 pl-4">
            <p className="min-w-0 flex-1 text-sm text-ink-muted">{STATUS_TEXT[data.status]}</p>
            <Button
              variant="secondary"
              onClick={() =>
                actions.habitAction(data, data.status === 'paused' ? 'resume' : 'restore')
              }
            >
              {data.status === 'paused' ? 'Resume' : 'Restore'}
            </Button>
          </div>
        )}

        {saved && SAVED_MESSAGES[saved] && <Notice tone="success">{SAVED_MESSAGES[saved]}</Notice>}

        <div ref={tabs}>
          <SegmentedTabs
            label="Sections"
            value={section}
            segments={HABIT_SECTIONS.map((value) => ({ value, label: SECTION_LABELS[value] }))}
            onChange={showSection}
            tabId={tabId}
          />
        </div>

        <SegmentPanel tabId={tabId(section)}>
          {section === 'progress' &&
            (entries.data ? (
              <div className="space-y-4">
                <StatTiles
                  stats={habitStats(data, entries.data, { today, weekStartsOn })}
                  identity={identity?.statement}
                  color={data.color}
                  appear={!progressSeen}
                />
                <Card
                  title="Last 12 weeks"
                  description={
                    archived
                      ? 'Restore the habit to edit its days.'
                      : 'Tap a week to change its days, or to log one you forgot.'
                  }
                >
                  <Heatmap
                    habit={data}
                    entries={entries.data}
                    today={today}
                    weekStartsOn={weekStartsOn}
                    onSelectWeek={
                      archived ? undefined : (start) => setWeek({ start, key: sheetKey() })
                    }
                    appear={!progressSeen}
                  />
                  {!entries.data.some((entry) => entry.habitId === data.id) && (
                    <p className="mt-4 text-sm text-ink-muted">{PLATEAU_OF_LATENT_POTENTIAL}</p>
                  )}
                </Card>
              </div>
            ) : (
              <LoadState error={entries.error} onRetry={() => void entries.refetch()} />
            ))}

          {section === 'design' && (
            <div className="space-y-4">
              <HabitCard card={card} color={data.color} />
              {!archived && (
                <ButtonLink variant="secondary" to={`/habits/${data.id}/edit`}>
                  Edit design
                </ButtonLink>
              )}
              <ContractCard habitId={data.id} />
            </div>
          )}

          {section === 'plans' && (
            <Card
              title="If-then plans"
              description="Plan for obstacles before they happen: “If X, then I will Y.”"
            >
              <ObstaclePlanList habit={data} />
            </Card>
          )}

          {section === 'slip-ups' && (
            <Card
              title="Slip-ups"
              description="Facts, not blame. Every slip ends with a next step."
              action={
                !archived && (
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
                  No slip-ups logged. When one happens, log it here or with “I slipped” on Today.
                  The first mistake is never the one that ruins you: never miss twice.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  <SlipPatternsCard kind={data.kind} slipUps={habitSlips} />
                  <SlipUpLog habit={data} slipUps={habitSlips} plans={plans.data ?? []} />
                </div>
              )}
            </Card>
          )}
        </SegmentPanel>
      </div>

      <AnimatePresence>
        {menu && (
          <ActionSheet
            key={menu}
            title={data.name}
            actions={menuActions}
            onClose={() => setMenu(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {week && entries.data && (
          <WeekSheet
            key={week.key}
            habit={data}
            entries={entries.data}
            weekStart={week.start}
            today={today}
            weekStartsOn={weekStartsOn}
            onSelectDay={editDay}
            onShowWeek={(start) => setWeek({ ...week, start })}
            onClose={() => setWeek(null)}
          />
        )}
      </AnimatePresence>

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
            key={confirmArchive}
            title={`Archive “${data.name}”?`}
            description="It leaves Today, and its history is kept. You can restore it any time."
            actions={[
              {
                label: 'Archive habit',
                icon: <ArchiveIcon />,
                onSelect: () => {
                  actions.habitAction(data, 'archive');
                  setConfirmArchive(null);
                },
              },
            ]}
            onClose={() => setConfirmArchive(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

/** The habit's contract at a glance, with the way to write or open it (Atomic Habits ch. 17). */
function ContractCard({ habitId }: { habitId: string }) {
  const contract = useContracts().data?.find((item) => item.habitId === habitId);
  return (
    <Card
      title="Habit contract"
      description={
        contract
          ? `${contract.commitment} · ${contract.signedAt ? 'Signed' : 'Not signed yet'}`
          : 'Put the commitment and what happens if you break it in writing.'
      }
    >
      <ButtonLink variant="secondary" to={`/habits/${habitId}/contract`}>
        {contract ? 'Open the contract' : 'Write a contract'}
      </ButtonLink>
    </Card>
  );
}
