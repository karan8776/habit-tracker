import {
  type GoldilocksSuggestionResponse,
  type Habit,
  type HabitDecision,
  type HabitWeekStats,
  LAW_TITLES,
  LAWS,
  type ReviewDecisionInput,
  type WeekComparisonResponse,
  type Weekday,
} from '@habit/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { ChevronDownIcon, ChevronUpIcon } from '../../components/icons';
import { Notice } from '../../components/Notice';
import { TextAreaField } from '../../components/TextAreaField';
import { defaultDecisionInput } from './decision-defaults';
import { DECISION_DESCRIPTIONS, DECISION_LABELS } from './review-text';
import { LevelChangeDialog, type LevelChangeResult } from './LevelChangeDialog';

const DECISION_OPTIONS = (
  ['keep', 'level-up', 'scale-down', 'redesign', 'pause', 'archive'] as const
).map((value) => ({ value, label: DECISION_LABELS[value] }));

interface HabitDecisionCardProps {
  habit: Habit;
  stats: HabitWeekStats;
  comparison: WeekComparisonResponse | undefined;
  suggestion: GoldilocksSuggestionResponse | undefined;
  weekStartsOn: Weekday;
  value: ReviewDecisionInput | undefined;
  error?: string;
  onChange: (next: ReviewDecisionInput) => void;
}

/**
 * One habit's card in step 4 ("Habit by habit", §3): the week's numbers, the Goldilocks
 * suggestion, and the decision picker. Level up / scale down open a small dialog for the new
 * target or schedule; redesign picks the law to fix. Starts collapsed to the suggested decision,
 * already filled in, so accepting every suggestion needs no taps at all.
 */
export function HabitDecisionCard({
  habit,
  stats,
  comparison,
  suggestion,
  weekStartsOn,
  value,
  error,
  onChange,
}: HabitDecisionCardProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const colors = HABIT_COLOR_CLASSES[habit.color];
  const decision = value?.decision ?? suggestion?.decision ?? 'keep';

  const change = (next: HabitDecision) =>
    onChange(defaultDecisionInput(habit, next, value?.note ?? null));
  const note = value?.note ?? '';
  const setNote = (text: string) =>
    onChange({
      ...(value ?? defaultDecisionInput(habit, decision, null)),
      note: text.trim() || null,
    });

  return (
    <section
      aria-label={habit.name}
      className={`rounded-card border p-4 ${error ? 'border-danger' : 'border-line'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`grid size-9 shrink-0 place-items-center rounded-full text-base ${colors.soft}`}
          >
            {habit.icon ?? <span className={`size-2.5 rounded-full ${colors.swatch}`} />}
          </span>
          <div>
            <p className="font-medium">{habit.name}</p>
            {suggestion && (
              <p className="text-xs text-ink-muted">
                Suggested: {DECISION_LABELS[suggestion.decision]}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="press grid size-9 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted"
          aria-label={expanded ? `Hide ${habit.name}’s numbers` : `Show ${habit.name}’s numbers`}
        >
          {expanded ? <ChevronUpIcon className="size-4" /> : <ChevronDownIcon className="size-4" />}
        </button>
      </div>

      {expanded && (
        <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-surface-muted p-3 text-sm sm:grid-cols-4">
          <Stat label="Done" value={stats.done} />
          <Stat label="Minimum" value={stats.minimum} />
          <Stat label="Skipped" value={stats.skipped} />
          <Stat label="Missed" value={stats.missed} />
          <Stat
            label="Consistency"
            value={`${Math.round(stats.consistency * 100)}%`}
            change={
              comparison?.consistencyChange != null
                ? Math.round(comparison.consistencyChange * 100)
                : undefined
            }
          />
          <Stat label="Recoveries" value={stats.recoveries} />
          <Stat label="Slip-ups" value={stats.slipUps} />
          <Stat label="Due" value={stats.due} />
        </dl>
      )}

      {suggestion?.reason && <p className="mt-3 text-sm text-ink-muted">{suggestion.reason}</p>}

      <div className="mt-3">
        <ChoiceGroup
          legend="Decision"
          value={decision}
          options={DECISION_OPTIONS}
          onChange={change}
        />
        <p className="mt-1.5 text-xs text-ink-muted">{DECISION_DESCRIPTIONS[decision]}</p>
      </div>

      {(decision === 'level-up' || decision === 'scale-down') && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
          <ChangeSummary habit={habit} value={value} decision={decision} />
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            Edit
          </Button>
        </div>
      )}

      {decision === 'redesign' && value?.decision === 'redesign' && (
        <div className="mt-3">
          <ChoiceGroup
            legend="Which law to fix?"
            value={value.lawToFix}
            options={LAWS.map((law) => ({ value: law, label: LAW_TITLES[habit.kind][law] }))}
            onChange={(lawToFix) => onChange({ ...value, lawToFix })}
          />
        </div>
      )}

      <TextAreaField
        label="Note (optional)"
        value={note}
        maxLength={300}
        rows={2}
        className="mt-3"
        onChange={(event) => setNote(event.target.value)}
      />

      {error && (
        <Notice tone="error">
          <p>{error}</p>
        </Notice>
      )}

      {dialogOpen && (decision === 'level-up' || decision === 'scale-down') && (
        <LevelChangeDialog
          habit={habit}
          decision={decision}
          weekStartsOn={weekStartsOn}
          value={valueAsLevelChange(value)}
          onClose={() => setDialogOpen(false)}
          onSave={(result) => onChange(applyLevelChange(habit, decision, value, result))}
        />
      )}
    </section>
  );
}

function valueAsLevelChange(value: ReviewDecisionInput | undefined): LevelChangeResult {
  if (value?.decision === 'level-up')
    return { measure: value.measure, fullVersion: value.fullVersion };
  if (value?.decision === 'scale-down') return { measure: value.measure, schedule: value.schedule };
  return {};
}

function applyLevelChange(
  habit: Habit,
  decision: 'level-up' | 'scale-down',
  value: ReviewDecisionInput | undefined,
  result: LevelChangeResult,
): ReviewDecisionInput {
  const note = value?.note ?? null;
  if (decision === 'level-up') {
    return {
      habitId: habit.id,
      decision,
      measure: result.measure ?? habit.measure,
      fullVersion: result.fullVersion ?? null,
      note,
    };
  }
  return { habitId: habit.id, decision, measure: result.measure, schedule: result.schedule, note };
}

function ChangeSummary({
  habit,
  value,
  decision,
}: {
  habit: Habit;
  value: ReviewDecisionInput | undefined;
  decision: 'level-up' | 'scale-down';
}) {
  const measure = value?.decision === decision ? value.measure : undefined;
  const schedule = value?.decision === 'scale-down' ? value.schedule : undefined;
  const parts: string[] = [];
  if (measure?.type === 'count') parts.push(`${measure.target} ${measure.unit}`);
  if (measure?.type === 'duration') parts.push(`${measure.targetMinutes} min`);
  if (schedule?.type === 'timesPerWeek') parts.push(`${schedule.times}×/week`);
  if (schedule?.type === 'specificDays') parts.push(`${schedule.days.length} days/week`);
  if (schedule?.type === 'daily') parts.push('every day');
  if (decision === 'level-up' && value?.decision === 'level-up' && value.fullVersion) {
    parts.push(value.fullVersion);
  }
  return (
    <p className="min-w-0 truncate text-ink-muted">
      {parts.length > 0 ? parts.join(' · ') : `No change set for ${habit.name} yet`}
    </p>
  );
}

function Stat({
  label,
  value,
  change,
}: {
  label: string;
  value: string | number;
  change?: number;
}) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="font-medium tabular-nums">
        {value}
        {change !== undefined && change !== 0 && (
          <span className={change > 0 ? 'text-ok' : 'text-warn'}>
            {' '}
            {change > 0 ? '↑' : '↓'}
            {Math.abs(change)}
          </span>
        )}
      </dd>
    </div>
  );
}
