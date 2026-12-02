import {
  type Habit,
  type HabitEntry,
  type Identity,
  type LocalDate,
  type Reflection,
  type ReviewCompleteRequest,
  type ReviewDecisionInput,
  type ReviewPreview,
  reviewDecisionOf,
  completeReviewIssues,
  reviewDecisionIssues,
  EMPTY_REFLECTION,
  type SlipUp,
  type WeeklyReview,
  type WeekRating,
  type Weekday,
  compareLocalDates,
  weekRange,
} from '@habit/shared';
import { useMemo, useState } from 'react';
import { fetchReview, useCompleteReview, useSaveReviewDraft } from '../../api/review';
import { useOutbox } from '../../api/sync/outbox-context';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { Notice } from '../../components/Notice';
import { StepFlow } from '../../components/StepFlow';
import { TextAreaField } from '../../components/TextAreaField';
import { SlipPatternsCard } from '../slip-ups/SlipPatternsCard';
import { defaultDecisionInput } from './decision-defaults';
import { HabitDecisionCard } from './HabitDecisionCard';
import { IdentityVotes } from './Scoreboard';
import { buildReviewPreview, enjoymentByHabit } from './preview';
import { ReviewSummary } from './ReviewSummary';
import { Scoreboard } from './Scoreboard';

const STEPS = [
  { id: 'scoreboard', title: 'Scoreboard' },
  { id: 'wins', title: 'Wins' },
  { id: 'slips', title: 'Slips & patterns' },
  { id: 'habits', title: 'Habit by habit' },
  { id: 'identity', title: 'Identity check' },
  { id: 'focus', title: 'Lessons & focus' },
  { id: 'summary', title: 'Summary & apply' },
] as const;

const RATING_OPTIONS = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));

interface WizardState {
  reflection: Reflection;
  decisions: Record<string, ReviewDecisionInput>;
  focusNextWeek: string;
  weekRating: WeekRating | null;
}

/** The decision each habit starts with: its saved one, else the (pre-selected) suggestion. */
function suggestedDecisions(
  activeHabits: readonly Habit[],
  preview: ReviewPreview,
): Record<string, ReviewDecisionInput> {
  const map: Record<string, ReviewDecisionInput> = {};
  for (const stats of preview.habitStats) {
    const habit = activeHabits.find((h) => h.id === stats.habitId);
    const suggestion = preview.suggestions.find((s) => s.habitId === stats.habitId);
    if (habit && suggestion)
      map[habit.id] = defaultDecisionInput(habit, suggestion.decision, {
        lawToFix: suggestion.lawToFix,
      });
  }
  return map;
}

function initialState(
  activeHabits: readonly Habit[],
  suggested: Record<string, ReviewDecisionInput>,
  existing: WeeklyReview | undefined,
): WizardState {
  const decisions: Record<string, ReviewDecisionInput> = {};
  for (const habit of activeHabits) {
    const saved = existing?.decisions.find((d) => d.habitId === habit.id);
    decisions[habit.id] = saved
      ? defaultDecisionInput(habit, saved.decision, {
          note: saved.note,
          lawToFix: saved.lawToFix ?? undefined,
          enjoyment: saved.enjoyment,
        })
      : (suggested[habit.id] ?? defaultDecisionInput(habit, 'keep'));
  }
  return {
    reflection: existing?.reflection ?? EMPTY_REFLECTION,
    decisions,
    focusNextWeek: existing?.focusNextWeek ?? '',
    weekRating: existing?.weekRating ?? null,
  };
}

interface ReviewWizardProps {
  weekStart: LocalDate;
  today: LocalDate;
  weekStartsOn: Weekday;
  habits: readonly Habit[];
  identities: readonly Identity[];
  entries: readonly HabitEntry[];
  slipUps: readonly SlipUp[];
  /** The draft as it was when the wizard opened: seeds its fields, but is never re-read live. */
  existingReview: WeeklyReview | undefined;
  /** The previous week's review, if it was completed: last week's "how it felt" (WR-11). */
  previousReview?: WeeklyReview | undefined;
  onComplete: () => void;
}

/**
 * The review wizard, steps 1–7 (docs/modules/04-weekly-review.md §3), on `StepFlow`. The
 * scoreboard is computed on the device (`buildReviewPreview`); each step's draft auto-saves when
 * you move on (§5 rule 3), through the outbox, so it works offline and resumes on another device.
 * Completing needs a connection: it re-reads the saved version itself, so it can't race a draft
 * save still on its way to the server.
 */
export function ReviewWizard({
  weekStart,
  today,
  weekStartsOn,
  habits,
  identities,
  entries,
  slipUps,
  existingReview,
  previousReview,
  onComplete,
}: ReviewWizardProps) {
  const activeHabits = useMemo(() => habits.filter((h) => h.status === 'active'), [habits]);
  const lastWeekFelt = useMemo(
    () =>
      previousReview?.status === 'completed' ? enjoymentByHabit(previousReview.decisions) : {},
    [previousReview],
  );
  const previewWith = (thisWeek: ReturnType<typeof enjoymentByHabit>) =>
    buildReviewPreview(
      habits,
      entries,
      slipUps,
      weekStart,
      { today, weekStartsOn },
      { thisWeek, lastWeek: lastWeekFelt },
    );
  const week = useMemo(() => weekRange(weekStart, weekStartsOn), [weekStart, weekStartsOn]);
  const weekSlips = useMemo(
    () =>
      slipUps.filter(
        (slip) =>
          compareLocalDates(slip.date, week.start) >= 0 &&
          compareLocalDates(slip.date, week.end) <= 0,
      ),
    [slipUps, week],
  );
  const [state, setState] = useState(() =>
    initialState(
      activeHabits,
      suggestedDecisions(activeHabits, previewWith(enjoymentByHabit(existingReview?.decisions))),
      existingReview,
    ),
  );
  // The suggestions follow the answers as they're given (a chore twice in a row changes them), but
  // they never overwrite a decision: the card offers the new suggestion instead.
  const thisWeekFelt = useMemo(
    () => enjoymentByHabit(Object.values(state.decisions)),
    [state.decisions],
  );
  const preview = useMemo(
    () => previewWith(thisWeekFelt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [habits, entries, slipUps, weekStart, today, weekStartsOn, thisWeekFelt, lastWeekFelt],
  );
  const [step, setStep] = useState<(typeof STEPS)[number]['id']>('scoreboard');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const saveDraft = useSaveReviewDraft();
  const completeReview = useCompleteReview();
  const outbox = useOutbox();

  const draftInput = () => ({
    reflection: state.reflection,
    decisions: Object.values(state.decisions),
    focusNextWeek: state.focusNextWeek,
    weekRating: state.weekRating,
  });

  const stepErrors = (id: (typeof STEPS)[number]['id']): Record<string, string> => {
    if (id === 'habits') {
      const issues: Record<string, string> = {};
      for (const habit of activeHabits) {
        const input = state.decisions[habit.id];
        const problem = input && reviewDecisionIssues(habit, input)[0];
        if (problem) issues[habit.id] = problem.message;
      }
      return issues;
    }
    if (id === 'focus') {
      return state.focusNextWeek.trim() ? {} : { focusNextWeek: 'Set one focus for next week' };
    }
    return {};
  };

  const goTo = (next: (typeof STEPS)[number]['id']) => {
    saveDraft(weekStart, draftInput());
    setErrors({});
    setStep(next);
  };

  const index = STEPS.findIndex((s) => s.id === step);

  const next = () => {
    const problems = stepErrors(step);
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }
    if (index < STEPS.length - 1) {
      goTo(STEPS[index + 1]!.id);
      return;
    }
    void complete();
  };

  async function complete() {
    const decisions = Object.values(state.decisions);
    const issues = [
      ...completeReviewIssues(
        activeHabits.map((h) => h.id),
        decisions,
        state.focusNextWeek,
      ),
      ...decisions.flatMap((input) => {
        const habit = activeHabits.find((h) => h.id === input.habitId);
        return habit ? reviewDecisionIssues(habit, input) : [];
      }),
    ];
    if (issues.length > 0) {
      setErrors(stepErrors('habits'));
      setFormError(issues[0]?.message);
      setStep(issues.some((i) => i.path[0] === 'focusNextWeek') ? 'focus' : 'habits');
      return;
    }

    setFormError(undefined);
    try {
      await outbox.flush();
      const latest = await fetchReview(weekStart);
      const request: ReviewCompleteRequest = { ...draftInput(), today };
      await completeReview.mutateAsync({ weekStart, version: latest.version, request });
      onComplete();
    } catch {
      setFormError('Couldn’t complete the review. Check your connection and try again.');
    }
  }

  const setDecision = (habit: Habit, input: ReviewDecisionInput) =>
    setState((s) => ({ ...s, decisions: { ...s.decisions, [habit.id]: input } }));

  return (
    <StepFlow
      label="Weekly review steps"
      steps={STEPS}
      step={step}
      onSelectStep={goTo}
      reached={STEPS.length - 1}
      onNext={next}
      nextLabel={step === 'summary' ? 'Complete review' : 'Next'}
      onBack={() => index > 0 && goTo(STEPS[index - 1]!.id)}
      finishing={completeReview.isPending}
      footer={formError && <Notice tone="error">{formError}</Notice>}
    >
      {step === 'scoreboard' && (
        <Scoreboard preview={preview} habits={habits} identities={identities} />
      )}

      {step === 'wins' && (
        <TextAreaField
          label="What went well? Which habit felt easiest?"
          rows={4}
          value={state.reflection.wins}
          maxLength={1000}
          onChange={(e) =>
            setState((s) => ({ ...s, reflection: { ...s.reflection, wins: e.target.value } }))
          }
        />
      )}

      {step === 'slips' && (
        <>
          <SlipPatternsCard
            kind={habits.find((h) => h.status === 'active')?.kind ?? 'build'}
            slipUps={weekSlips}
          />
          <TextAreaField
            label="What got in the way?"
            rows={4}
            value={state.reflection.challenges}
            maxLength={1000}
            onChange={(e) =>
              setState((s) => ({
                ...s,
                reflection: { ...s.reflection, challenges: e.target.value },
              }))
            }
          />
        </>
      )}

      {step === 'habits' && (
        <div className="flex flex-col gap-3">
          {activeHabits.length === 0 ? (
            <p className="text-sm text-ink-muted">No active habits to decide on.</p>
          ) : (
            activeHabits.map((habit) => {
              const stats = preview.habitStats.find((s) => s.habitId === habit.id);
              if (!stats) return null;
              return (
                <HabitDecisionCard
                  key={habit.id}
                  habit={habit}
                  stats={stats}
                  comparison={preview.comparison.find((c) => c.habitId === habit.id)}
                  suggestion={preview.suggestions.find((s) => s.habitId === habit.id)}
                  weekStartsOn={weekStartsOn}
                  value={state.decisions[habit.id]}
                  error={errors[habit.id]}
                  onChange={(input) => setDecision(habit, input)}
                />
              );
            })
          )}
        </div>
      )}

      {step === 'identity' && (
        <>
          <IdentityVotes identityVotes={preview.identityVotes} identities={identities} />
          <TextAreaField
            label="Did my actions vote for who I want to become? What would that person do next week?"
            rows={4}
            value={state.reflection.identity}
            maxLength={1000}
            onChange={(e) =>
              setState((s) => ({
                ...s,
                reflection: { ...s.reflection, identity: e.target.value },
              }))
            }
          />
        </>
      )}

      {step === 'focus' && (
        <>
          <TextAreaField
            label="One lesson from this week"
            rows={3}
            value={state.reflection.lessons}
            maxLength={1000}
            onChange={(e) =>
              setState((s) => ({ ...s, reflection: { ...s.reflection, lessons: e.target.value } }))
            }
          />
          <TextAreaField
            label="My one focus for next week"
            rows={2}
            value={state.focusNextWeek}
            maxLength={200}
            error={errors['focusNextWeek']}
            onChange={(e) => setState((s) => ({ ...s, focusNextWeek: e.target.value }))}
          />
          <ChoiceGroup
            legend="This week, overall"
            value={state.weekRating ?? undefined}
            options={RATING_OPTIONS}
            onChange={(n) => setState((s) => ({ ...s, weekRating: n }))}
          />
        </>
      )}

      {step === 'summary' && (
        <ReviewSummary
          habitStats={preview.habitStats}
          identityVotes={preview.identityVotes}
          reflection={state.reflection}
          decisions={Object.values(state.decisions).map(reviewDecisionOf)}
          focusNextWeek={state.focusNextWeek}
          weekRating={state.weekRating}
          habits={habits}
        />
      )}
    </StepFlow>
  );
}
