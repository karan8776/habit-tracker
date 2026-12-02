import {
  INSIGHT_WINDOWS,
  type Insights,
  type InsightsQuery,
  type InsightWeekday,
} from '@habit/shared';
import { useState } from 'react';
import { useInsights } from '../../api/insights';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { EmptyState } from '../../components/EmptyState';
import { TrayArt } from '../../components/illustrations';
import { ScreenHeader } from '../../components/ScreenHeader';
import { formatDay, weekdayNames } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { percentText } from '../designer/habit-list';
import { LoadState } from '../designer/LoadState';
import { CATEGORY_LABELS } from '../slip-ups/planner-text';
import { DAY_PART_LABELS } from '../tracker/today-text';

const WINDOW_OPTIONS = INSIGHT_WINDOWS.map((value) => ({ value, label: `${value} days` }));

/**
 * `/habits/insights`: trends and patterns across every habit (Phase 7). It answers four questions:
 * am I getting steadier, which days are hardest, do I lean on the 2-minute version, and do my
 * if-then plans work. The numbers come from the same rules as the habit pages, computed on the
 * device, so it works offline.
 */
export function InsightsPage() {
  const today = useToday();
  const [days, setDays] = useState<InsightsQuery['days']>(90);
  const insights = useInsights(days, today);

  return (
    <>
      <ScreenHeader title="Insights" back={{ to: '/habits', label: 'Habits' }}>
        <p className="text-sm text-ink-muted">
          What your check-ins say about you. Look for patterns, not for blame.
        </p>
      </ScreenHeader>
      <div className="space-y-4">
        <ChoiceGroup legend="Look back" value={days} options={WINDOW_OPTIONS} onChange={setDays} />
        {!insights.data ? (
          <LoadState error={insights.error} onRetry={() => void insights.refetch()} rows={3} />
        ) : insights.data.habits.length === 0 || insights.data.overall.due === 0 ? (
          <EmptyState art={<TrayArt />} title="Not enough to show yet">
            <p>Insights appear after your habits have had a few days to run. Keep checking in.</p>
          </EmptyState>
        ) : (
          <Dashboard data={insights.data} />
        )}
      </div>
    </>
  );
}

export function Dashboard({ data }: { data: Insights }) {
  return (
    <>
      <Summary data={data} />
      <TrendCard data={data} />
      <WeekdaysCard data={data} />
      <DayPartsCard data={data} />
      <LevelsCard data={data} />
      <PlansCard data={data} />
      <HabitsCard data={data} />
    </>
  );
}

const card = 'rounded-card border border-line bg-surface p-4';

function Summary({ data }: { data: Insights }) {
  const { overall } = data;
  const tiles = [
    { label: 'Consistency', value: percentText(overall.rate), note: 'of due days completed' },
    {
      label: 'Never miss twice',
      value: percentText(overall.recoveryRate),
      note: 'misses bounced back from',
    },
    { label: 'Full version', value: percentText(overall.fullShare), note: 'of your completions' },
    { label: 'Slip-ups', value: String(overall.slips), note: 'logged' },
  ];
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-card border border-line bg-surface p-3">
          <p className="text-xs text-ink-muted">{tile.label}</p>
          <p className="text-2xl font-semibold">{tile.value}</p>
          <p className="text-xs text-ink-muted">{tile.note}</p>
        </div>
      ))}
    </section>
  );
}

function Bar({ rate, label }: { rate: number | null; label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className="flex h-24 w-full items-end rounded-sm bg-surface-muted"
    >
      <div
        className="w-full rounded-sm bg-brand"
        style={{ height: rate === null ? 0 : `${Math.max(4, Math.round(rate * 100))}%` }}
      />
    </div>
  );
}

function TrendCard({ data }: { data: Insights }) {
  const weeks = data.weeks.slice(-26); // the chart shows at most half a year of weeks
  const rated = weeks.filter((week) => week.rate !== null);
  const first = rated[0]?.rate ?? null;
  const last = rated.at(-1)?.rate ?? null;
  const change = first !== null && last !== null && rated.length >= 3 ? last - first : null;
  return (
    <section aria-labelledby="trend-heading" className={card}>
      <h2 id="trend-heading" className="font-semibold">
        Weekly trend
      </h2>
      {change !== null && (
        <p className="text-sm text-ink-muted">
          {Math.abs(change) < 0.03
            ? 'Steady: about the same as when this period began.'
            : change > 0
              ? `Up ${Math.round(change * 100)} points since the first week shown.`
              : `Down ${Math.round(-change * 100)} points since the first week shown.`}
        </p>
      )}
      <ol className="mt-3 flex items-end gap-1" aria-label="Consistency by week">
        {weeks.map((week) => (
          <li key={week.weekStart} className="min-w-0 flex-1">
            <Bar
              rate={week.rate}
              label={`Week of ${formatDay(week.weekStart, { day: 'numeric', month: 'short' })}: ${percentText(week.rate)}`}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

function WeekdaysCard({ data }: { data: Insights }) {
  const names = weekdayNames();
  // Monday first, like the week.
  const ordered: InsightWeekday[] = [1, 2, 3, 4, 5, 6, 0].map((day) => data.weekdays[day]!);
  return (
    <section aria-labelledby="weekday-heading" className={card}>
      <h2 id="weekday-heading" className="font-semibold">
        Best and worst days
      </h2>
      <p className="text-sm text-ink-muted" role="status">
        {data.bestWeekday === null || data.worstWeekday === null
          ? 'Not enough days yet to tell them apart.'
          : `${names[data.bestWeekday]}s are your strongest day; ${names[data.worstWeekday]}s are the hardest. Plan for them.`}
      </p>
      <ol className="mt-3 grid grid-cols-7 gap-1" aria-label="Completion by weekday">
        {ordered.map((day) => (
          <li key={day.weekday} className="text-center text-xs text-ink-muted">
            <Bar
              rate={day.rate}
              label={`${names[day.weekday]}: ${percentText(day.rate)} of ${day.due} due`}
            />
            <span className={day.weekday === data.worstWeekday ? 'font-semibold text-ink' : ''}>
              {names[day.weekday]!.slice(0, 3)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DayPartsCard({ data }: { data: Insights }) {
  const { bestDayPart, worstDayPart } = data;
  const plural = (part: NonNullable<typeof bestDayPart>) => `${DAY_PART_LABELS[part]}s`;
  return (
    <section aria-labelledby="day-part-heading" className={card}>
      <h2 id="day-part-heading" className="font-semibold">
        Time of day
      </h2>
      <p className="text-sm text-ink-muted" role="status">
        {bestDayPart === null || worstDayPart === null
          ? 'Not enough yet to tell the parts of the day apart.'
          : `${plural(bestDayPart)} are your strongest part of the day; ${plural(worstDayPart).toLowerCase()} are the hardest.`}
      </p>
      <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Completion by time of day">
        {data.dayParts.map((part) => (
          <li key={part.part} className="text-center text-xs text-ink-muted">
            <Bar
              rate={part.rate}
              label={`${DAY_PART_LABELS[part.part]}: ${percentText(part.rate)} of ${part.due} due`}
            />
            <span className={part.part === worstDayPart ? 'font-semibold text-ink' : ''}>
              {DAY_PART_LABELS[part.part]}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-ink-muted">
        By each habit’s planned time, not when you checked it off. Habits you’re breaking and habits
        with no time aren’t counted.
      </p>
    </section>
  );
}

function LevelsCard({ data }: { data: Insights }) {
  const { full, minimum, completed, fullShare } = data.overall;
  return (
    <section aria-labelledby="levels-heading" className={card}>
      <h2 id="levels-heading" className="font-semibold">
        Full version or 2-minute version
      </h2>
      {completed === 0 ? (
        <p className="text-sm text-ink-muted">No completions in this period.</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`${full} full, ${minimum} minimum`}
            className="mt-2 flex h-3 overflow-hidden rounded-full bg-surface-muted"
          >
            <div className="bg-brand" style={{ width: `${Math.round((fullShare ?? 0) * 100)}%` }} />
            <div className="bg-habit-amber" style={{ flex: 1 }} />
          </div>
          <p className="mt-2 text-sm">
            {full} full · {minimum} minimum
          </p>
          <p className="text-sm text-ink-muted">
            {minimum === 0
              ? 'You always did the full version.'
              : (fullShare ?? 0) < 0.5
                ? 'Most days were the 2-minute version. That counts: showing up is the habit. If it feels too easy, level up; if the full version keeps feeling too hard, make it smaller.'
                : 'Mostly the full version, with the 2-minute one as a safety net. That’s the goal.'}
          </p>
        </>
      )}
    </section>
  );
}

function PlansCard({ data }: { data: Insights }) {
  const { plans } = data;
  return (
    <section aria-labelledby="plans-heading" className={card}>
      <h2 id="plans-heading" className="font-semibold">
        If-then plans
      </h2>
      {plans.used === 0 ? (
        <p className="text-sm text-ink-muted">
          No plan has been put to the test in this period. When you slip, name the plan you had.
        </p>
      ) : (
        <>
          <p className="text-sm text-ink-muted">
            Your plans worked {plans.worked} of {plans.used} times ({percentText(plans.rate)}).
          </p>
          <ul className="mt-2 space-y-2">
            {plans.items.map((plan) => (
              <li key={plan.planId} className="rounded-xl bg-surface-muted p-3 text-sm">
                <p>
                  <span className="font-medium">If</span> {plan.ifTrigger},{' '}
                  <span className="font-medium">then</span> {plan.thenResponse}
                </p>
                <p className="text-ink-muted">
                  {plan.habitName} · {CATEGORY_LABELS[plan.category]} · worked {plan.worked} of{' '}
                  {plan.used} ({percentText(plan.rate)})
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function HabitsCard({ data }: { data: Insights }) {
  const habits = [...data.habits].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  return (
    <section aria-labelledby="habits-heading" className={card}>
      <h2 id="habits-heading" className="font-semibold">
        Habit by habit
      </h2>
      <ul className="mt-2 divide-y divide-line">
        {habits.map((habit) => (
          <li key={habit.habitId} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate">{habit.name}</span>
            <span className="shrink-0 text-ink-muted">
              {percentText(habit.rate)} · {habit.full} full · {habit.minimum} min · {habit.slips}{' '}
              slip{habit.slips === 1 ? '' : 's'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
