import {
  type Habit,
  type HabitOverview,
  habitOverview,
  type HabitStatus,
  identityVotes,
  type Weekday,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabits, useIdentities } from '../../api/designer';
import { useEntries } from '../../api/tracker';
import { ActionSheet, type SheetAction } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  HabitsIcon,
  IdentityIcon,
  MoreIcon,
  NoteIcon,
  PlusIcon,
} from '../../components/icons';
import { Link } from '../../components/Link';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SegmentedControl } from '../../components/SegmentedControl';
import { SyncPullToRefresh } from '../../components/SyncPullToRefresh';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useToday } from '../../lib/useToday';
import { groupByIdentity, type HabitGroup, moveId, votesText } from './habit-list';
import { HabitGroupList } from './HabitGroupList';
import { HabitListCard } from './HabitListCard';
import { ONE_PERCENT_BETTER } from '../../lib/educational-copy';
import { EmptyState } from '../../components/EmptyState';
import { TrayArt } from '../../components/illustrations';
import { LoadState } from './LoadState';

const FILTERS: readonly HabitStatus[] = ['active', 'paused', 'archived'];
const FILTER_LABELS: Record<HabitStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
};
const EMPTY_FILTER: Record<HabitStatus, { title: string; hint?: string }> = {
  active: {
    title: 'No active habits.',
    hint: ONE_PERCENT_BETTER,
  },
  paused: {
    title: 'No paused habits.',
    hint: 'Pausing a habit stops its due days, so no misses build up.',
  },
  archived: {
    title: 'No archived habits.',
    hint: 'Archiving hides a habit from Today and keeps its history.',
  },
};

const LAWS = [
  ['Make it obvious', 'I will [behavior] at [time] in [location].'],
  ['Make it attractive', 'Pair it with something you enjoy.'],
  ['Make it easy', 'Start with a 2-minute version.'],
  ['Make it satisfying', 'Reward yourself straight away.'],
] as const;

/** Each opening of a sheet gets its own key, so one reopened while the last leaves is new. */
const sheetKey = () => crypto.randomUUID();

interface OpenMenu {
  habitId: string;
  /** The ids of its group, in order (what Move up / Move down reorder). */
  groupIds: string[];
  key: string;
}

/**
 * `/habits` (docs/04-ux-and-navigation.md §2.2, docs/08-mobile-app-experience.md §4.4): the
 * habits under the identity they vote for (with its votes), each card with its last 7 days, its
 * consistency and never miss twice. Active · Paused · Archived as a segmented control (the URL's
 * `?show=` remembers it), "+" for a new habit or identity, hold a card and drag it to reorder
 * (or ⋯ → Move up / Move down), and pull down to sync.
 */
export function HabitsPage() {
  const habits = useHabits();
  const identities = useIdentities();
  const entries = useEntries();
  const today = useToday();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const actions = useDesignerActions();
  const touch = useMediaQuery('(pointer: coarse)');
  const [params, setParams] = useSearchParams();
  // Local state, so the filter switches at once; the URL mirrors it (back button, reloads).
  const [filter, setFilter] = useState<HabitStatus>(() => {
    const requested = params.get('show') as HabitStatus | null;
    return requested && FILTERS.includes(requested) ? requested : 'active';
  });
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [create, setCreate] = useState<string | null>(null);

  const showFilter = (value: HabitStatus) => {
    setFilter(value);
    setParams(value === 'active' ? {} : { show: value }, { replace: true });
  };

  // Once the check-ins are there (from the cache, usually at once): each card's numbers, and
  // each identity's votes. The list doesn't wait for them.
  const overviews = useMemo(() => {
    const map = new Map<string, HabitOverview>();
    if (!habits.data || !entries.data) return map;
    for (const habit of habits.data) {
      map.set(habit.id, habitOverview(habit, entries.data, { today, weekStartsOn }));
    }
    return map;
  }, [habits.data, entries.data, today, weekStartsOn]);
  const votes = useMemo(
    () =>
      habits.data && entries.data
        ? new Map(
            identityVotes(habits.data, entries.data).map((item) => [item.identityId, item.votes]),
          )
        : undefined,
    [habits.data, entries.data],
  );

  const header = (
    <>
      <ScreenHeader
        title="Habits"
        sync
        actions={
          <button
            type="button"
            aria-label="New habit or identity"
            aria-haspopup="dialog"
            onClick={() => setCreate(sheetKey())}
            className="press grid size-11 place-items-center rounded-full text-brand hover:bg-brand-soft"
          >
            <PlusIcon className="size-6" />
          </button>
        }
      />
      <SyncPullToRefresh />
    </>
  );

  const createSheet = (
    <AnimatePresence>
      {create && (
        <ActionSheet
          key={create}
          title="Create"
          actions={[
            {
              label: 'New habit',
              detail: 'Design it with the Four Laws',
              icon: <HabitsIcon />,
              to: '/habits/new',
              onSelect: () => setCreate(null),
            },
            {
              label: 'New identity',
              detail: 'Who you want to become',
              icon: <IdentityIcon />,
              to: '/identities/new',
              onSelect: () => setCreate(null),
            },
          ]}
          onClose={() => setCreate(null)}
        />
      )}
    </AnimatePresence>
  );

  if (!habits.data || !identities.data) {
    return (
      <>
        {header}
        <LoadState
          error={habits.error ?? identities.error}
          onRetry={() => void Promise.all([habits.refetch(), identities.refetch()])}
        />
        {createSheet}
      </>
    );
  }

  const all = habits.data;
  const counts = Object.fromEntries(
    FILTERS.map((status) => [status, all.filter((habit) => habit.status === status).length]),
  ) as Record<HabitStatus, number>;
  const groups = groupByIdentity(all, identities.data, filter);
  const nothingYet = all.length === 0 && identities.data.length === 0;

  const openMenu = (habit: Habit, group: HabitGroup) =>
    setMenu({
      habitId: habit.id,
      groupIds: group.habits.map((item) => item.id),
      key: sheetKey(),
    });
  const menuHabit = menu && all.find((habit) => habit.id === menu.habitId);
  const menuActions = (habit: Habit, groupIds: string[]): SheetAction[] => {
    const move = (by: -1 | 1) => {
      const ids = moveId(groupIds, habit.id, by);
      return (
        ids &&
        (() => {
          actions.reorderHabits(ids);
          setMenu(null);
        })
      );
    };
    const up = move(-1);
    const down = move(1);
    return [
      ...(up ? [{ label: 'Move up', icon: <ArrowUpIcon />, onSelect: up }] : []),
      ...(down ? [{ label: 'Move down', icon: <ArrowDownIcon />, onSelect: down }] : []),
      {
        label: 'Edit design',
        detail: 'The Four Laws, schedule and target',
        icon: <NoteIcon />,
        to: `/habits/${habit.id}/edit`,
        onSelect: () => setMenu(null),
      },
    ];
  };

  return (
    <>
      {header}
      <div className="space-y-6">
        {nothingYet ? (
          <section className="rounded-card border border-dashed border-line bg-surface p-5 md:p-6">
            <h2 className="text-lg font-semibold">Design your first habit</h2>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-muted">
              <p>
                Build a system, not just goals. Start with who you want to become, then design one
                small habit with the Four Laws. Success comes from the design, not from willpower.
              </p>
              <ol className="grid gap-2 pt-1 sm:grid-cols-2">
                {LAWS.map(([law, hint], index) => (
                  <li key={law} className="rounded-xl bg-surface-muted p-3">
                    <span className="block font-medium text-ink">
                      {index + 1}. {law}
                    </span>
                    {hint}
                  </li>
                ))}
              </ol>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink to="/habits/new">New habit</ButtonLink>
              <ButtonLink to="/identities/new" variant="secondary">
                New identity
              </ButtonLink>
            </div>
          </section>
        ) : (
          <>
            <SegmentedControl
              label="Show"
              value={filter}
              segments={FILTERS.map((value) => ({
                value,
                label: FILTER_LABELS[value],
                count: counts[value],
                name: `${FILTER_LABELS[value]} (${counts[value]})`,
              }))}
              onChange={showFilter}
            />

            {groups.length === 0 && (
              <EmptyState art={<TrayArt />} title={EMPTY_FILTER[filter].title}>
                {EMPTY_FILTER[filter].hint}
              </EmptyState>
            )}

            {groups.map((group) => {
              const { identity } = group;
              const identityVoteCount = identity && votes?.get(identity.id);
              return (
                <section
                  key={group.key}
                  aria-label={identity?.statement ?? 'Habits without an identity'}
                >
                  <div className="mb-2 flex items-center justify-between gap-2 pl-1">
                    <div className="min-w-0">
                      <h2 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                        {identity ? identity.statement : 'No identity yet'}
                      </h2>
                      {identity && (votes || identity.status === 'archived') && (
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {[
                            votes && votesText(identityVoteCount ?? 0),
                            identity.status === 'archived' && 'Archived identity',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                    {identity && (
                      <Link
                        to={`/identities/${identity.id}`}
                        className="press -my-2 grid size-11 shrink-0 place-items-center rounded-full text-brand hover:bg-brand-soft"
                        aria-label={`Open identity: ${identity.statement}`}
                      >
                        <ChevronRightIcon className="size-5" />
                      </Link>
                    )}
                  </div>
                  {group.habits.length === 0 ? (
                    <p className="rounded-card border border-dashed border-line px-4 py-3 text-sm text-ink-muted">
                      No habits vote for this identity yet.{' '}
                      <Link
                        to={`/habits/new?identity=${identity?.id ?? ''}`}
                        className="press font-medium text-brand underline underline-offset-4"
                      >
                        Design one
                      </Link>
                    </p>
                  ) : (
                    <HabitGroupList
                      habits={group.habits}
                      reorderable={filter === 'active' && group.habits.length > 1}
                      onReorder={(ids) => actions.reorderHabits(ids)}
                      onHold={filter === 'active' ? (habit) => openMenu(habit, group) : undefined}
                      renderCard={(habit, lifted) => (
                        <HabitListCard
                          habit={habit}
                          habits={all}
                          weekStartsOn={weekStartsOn}
                          today={today}
                          overview={overviews.get(habit.id)}
                          lifted={lifted}
                          actions={
                            habit.status === 'paused' ? (
                              <Button
                                variant="secondary"
                                onClick={() => actions.habitAction(habit, 'resume')}
                                aria-label={`Resume ${habit.name}`}
                              >
                                Resume
                              </Button>
                            ) : habit.status === 'archived' ? (
                              <Button
                                variant="secondary"
                                onClick={() => actions.habitAction(habit, 'restore')}
                                aria-label={`Restore ${habit.name}`}
                              >
                                Restore
                              </Button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`More options for ${habit.name}`}
                                aria-haspopup="dialog"
                                onClick={() => openMenu(habit, group)}
                                className="press grid size-11 place-items-center rounded-full text-ink-muted hover:bg-surface-muted"
                              >
                                <MoreIcon className="size-5" />
                              </button>
                            )
                          }
                        />
                      )}
                    />
                  )}
                </section>
              );
            })}
          </>
        )}
        <Link
          to="/habits/scorecard"
          className="press flex min-h-11 items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 hover:bg-surface-muted"
        >
          <span>
            <span className="block font-medium">Habits Scorecard</span>
            <span className="block text-sm text-ink-muted">
              Notice what you already do in a day, before you change anything.
            </span>
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-ink-muted" />
        </Link>
        <Link
          to="/habits/environment"
          className="press flex min-h-11 items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 hover:bg-surface-muted"
        >
          <span>
            <span className="block font-medium">Environment audit</span>
            <span className="block text-sm text-ink-muted">
              Make good cues obvious and hide the bad ones, in your places, screens and people.
            </span>
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-ink-muted" />
        </Link>
        <Link
          to="/habits/insights"
          className="press flex min-h-11 items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 hover:bg-surface-muted"
        >
          <span>
            <span className="block font-medium">Insights</span>
            <span className="block text-sm text-ink-muted">
              Trends, your best and worst days, and whether your plans work.
            </span>
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-ink-muted" />
        </Link>
      </div>

      {createSheet}
      <AnimatePresence>
        {menu && menuHabit && (
          <ActionSheet
            key={menu.key}
            title={menuHabit.name}
            description={
              menu.groupIds.length > 1 && touch ? 'Or hold its card and drag it.' : undefined
            }
            actions={menuActions(menuHabit, menu.groupIds)}
            onClose={() => setMenu(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
