import type { Habit, HabitStatus, Identity, Weekday } from '@habit/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabits, useIdentities } from '../../api/designer';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';
import { HabitSummary } from './HabitSummary';
import { LoadState } from './LoadState';

const FILTERS: readonly HabitStatus[] = ['active', 'paused', 'archived'];
const FILTER_LABELS: Record<HabitStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
};
const EMPTY_FILTER: Record<HabitStatus, string> = {
  active: 'No active habits.',
  paused: 'No paused habits. Pausing a habit stops its due days, so no misses build up.',
  archived: 'No archived habits. Archiving hides a habit from Today and keeps its history.',
};

const LAWS = [
  ['Make it obvious', 'I will [behavior] at [time] in [location].'],
  ['Make it attractive', 'Pair it with something you enjoy.'],
  ['Make it easy', 'Start with a 2-minute version.'],
  ['Make it satisfying', 'Reward yourself straight away.'],
] as const;

interface Group {
  key: string;
  identity?: Identity;
  habits: Habit[];
}

/** Habits grouped under the identity they vote for (UX §2.2); habits without one come last. */
function groupByIdentity(
  habits: readonly Habit[],
  identities: readonly Identity[],
  filter: HabitStatus,
): Group[] {
  const shown = habits.filter((habit) => habit.status === filter);
  const known = new Set(identities.map((identity) => identity.id));
  const ordered = [
    ...identities.filter((identity) => identity.status === 'active'),
    ...identities.filter((identity) => identity.status === 'archived'),
  ];
  const groups: Group[] = ordered
    .map((identity) => ({
      key: identity.id,
      identity,
      habits: shown.filter((habit) => habit.identityId === identity.id),
    }))
    // Active identities stay visible (inviting a first habit); archived ones only with habits.
    .filter(
      (group) =>
        group.habits.length > 0 || (filter === 'active' && group.identity.status === 'active'),
    );
  const loose = shown.filter((habit) => !habit.identityId || !known.has(habit.identityId));
  if (loose.length > 0) groups.push({ key: 'none', habits: loose });
  return groups;
}

/** `/habits`: identities and their habits, with an Active / Paused / Archived filter. */
export function HabitsPage() {
  const habits = useHabits();
  const identities = useIdentities();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const actions = useDesignerActions();
  const [params, setParams] = useSearchParams();
  // Local state, so the filter switches at once; the URL mirrors it (back button, reloads).
  const [filter, setFilter] = useState<HabitStatus>(() => {
    const requested = params.get('show') as HabitStatus | null;
    return requested && FILTERS.includes(requested) ? requested : 'active';
  });
  const showFilter = (value: HabitStatus) => {
    setFilter(value);
    setParams(value === 'active' ? {} : { show: value }, { replace: true });
  };

  const header = (
    <PageHeader title="Habits" aside={<SyncStatus />}>
      <p>Build a system, not just goals: every habit starts from who you want to become.</p>
    </PageHeader>
  );

  if (!habits.data || !identities.data) {
    return (
      <>
        {header}
        <LoadState
          error={habits.error ?? identities.error}
          onRetry={() => void Promise.all([habits.refetch(), identities.refetch()])}
        />
      </>
    );
  }

  const all = habits.data;
  const counts = Object.fromEntries(
    FILTERS.map((status) => [status, all.filter((habit) => habit.status === status).length]),
  ) as Record<HabitStatus, number>;
  const groups = groupByIdentity(all, identities.data, filter);
  const nothingYet = all.length === 0 && identities.data.length === 0;

  const move = (group: Group, index: number, by: -1 | 1) => {
    const ids = group.habits.map((habit) => habit.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    actions.reorderHabits(ids);
  };

  return (
    <>
      {header}
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          <ButtonLink to="/habits/new">New habit</ButtonLink>
          <ButtonLink to="/identities/new" variant="secondary">
            New identity
          </ButtonLink>
        </div>

        {nothingYet ? (
          <section className="rounded-2xl border border-dashed border-line bg-surface p-5 md:p-6">
            <h2 className="text-lg font-semibold">Design your first habit</h2>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-muted">
              <p>
                Start with who you want to become, then design one small habit with the Four Laws.
                Success comes from the design, not from willpower.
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
          </section>
        ) : (
          <>
            <ChoiceGroup
              legend="Show"
              value={filter}
              options={FILTERS.map((value) => ({
                value,
                label: `${FILTER_LABELS[value]} (${counts[value]})`,
              }))}
              onChange={showFilter}
            />

            {groups.length === 0 && (
              <p className="text-sm text-ink-muted">{EMPTY_FILTER[filter]}</p>
            )}

            {groups.map((group) => (
              <section
                key={group.key}
                aria-label={group.identity?.statement ?? 'Habits without an identity'}
                className="rounded-2xl border border-line bg-surface p-5 md:p-6"
              >
                <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {group.identity ? group.identity.statement : 'No identity yet'}
                    </h2>
                    {group.identity?.status === 'archived' && (
                      <p className="text-xs text-ink-muted">Archived identity</p>
                    )}
                  </div>
                  {group.identity && (
                    <Link
                      to={`/identities/${group.identity.id}`}
                      className="press rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-brand-soft"
                      aria-label={`Open identity: ${group.identity.statement}`}
                    >
                      Open
                    </Link>
                  )}
                </div>
                {group.habits.length === 0 ? (
                  <p className="py-2 text-sm text-ink-muted">
                    No habits vote for this identity yet.{' '}
                    <Link
                      to={`/habits/new?identity=${group.identity?.id ?? ''}`}
                      className="press font-medium text-brand underline underline-offset-4"
                    >
                      Design one
                    </Link>
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {group.habits.map((habit, index) => (
                      <li key={habit.id}>
                        <HabitSummary
                          habit={habit}
                          habits={all}
                          weekStartsOn={weekStartsOn}
                          actions={
                            <>
                              {habit.status === 'paused' && (
                                <Button
                                  variant="secondary"
                                  onClick={() => actions.habitAction(habit, 'resume')}
                                  aria-label={`Resume ${habit.name}`}
                                >
                                  Resume
                                </Button>
                              )}
                              {habit.status === 'archived' && (
                                <Button
                                  variant="secondary"
                                  onClick={() => actions.habitAction(habit, 'restore')}
                                  aria-label={`Restore ${habit.name}`}
                                >
                                  Restore
                                </Button>
                              )}
                              {habit.status === 'active' && group.habits.length > 1 && (
                                <>
                                  <Button
                                    variant="ghost"
                                    className="px-2"
                                    disabled={index === 0}
                                    onClick={() => move(group, index, -1)}
                                    aria-label={`Move ${habit.name} up`}
                                  >
                                    ↑
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    className="px-2"
                                    disabled={index === group.habits.length - 1}
                                    onClick={() => move(group, index, 1)}
                                    aria-label={`Move ${habit.name} down`}
                                  >
                                    ↓
                                  </Button>
                                </>
                              )}
                            </>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}
