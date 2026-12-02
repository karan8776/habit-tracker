import {
  addDays,
  type Alignment,
  completePeriodIssues,
  type IntegrityAnswer,
  type PeriodicReview,
  type PeriodKind,
  PeriodReflectionSchema,
  periodOf,
  periodRange,
  previousPeriod,
  VALUE_MAX,
  VALUES_MAX,
} from '@habit/shared';
import { type FormEvent, useState } from 'react';
import { useOnline } from '../../api/online';
import {
  useCompletePeriodicReview,
  usePeriodicReview,
  useSavePeriodicDraft,
} from '../../api/periodic-reviews';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/toast-context';
import { formatDay } from '../../lib/format';
import { useToday } from '../../lib/useToday';
import { percentText } from '../designer/habit-list';
import { LoadState } from '../designer/LoadState';
import { serverErrorMessage } from '../settings/form-errors';

const KINDS = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
] as const;
const ANSWERS: { value: IntegrityAnswer; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'partly', label: 'Partly' },
  { value: 'no', label: 'No' },
];
const ALIGNMENT_TEXT: Record<Alignment, string> = {
  strong: 'Your actions backed this up',
  mixed: 'Your actions partly backed this up',
  weak: 'Your actions rarely backed this up',
  untested: 'No habits were tested against this',
};

/** "November 2026" or "2026". */
function periodLabel(kind: PeriodKind, period: string): string {
  return kind === 'annual' ? period : formatDay(`${period}-01`, { month: 'long', year: 'numeric' });
}

/** The month or year after `period`. */
const nextPeriod = (kind: PeriodKind, period: string) =>
  periodOf(kind, addDays(periodRange(kind, period).to, 1));

/**
 * `/review/periodic`: the monthly and annual review (Atomic Habits ch. 20). The facts are filled
 * in; you reflect, name one focus and, once a year, check that your identities and values match
 * what you actually did (the integrity report). The facts are computed on the device and drafts
 * are queued, so it works offline; only completing a review needs a connection.
 */
export function PeriodicReviewPage() {
  const today = useToday();
  const [kind, setKind] = useState<PeriodKind>('monthly');
  const current = periodOf(kind, today);
  // A month is reviewed once it has ended, so start on the last one; a year on this one.
  const [period, setPeriod] = useState(() => previousPeriod('monthly', periodOf('monthly', today)));
  const shown = period.length === (kind === 'annual' ? 4 : 7) ? period : current;
  const review = usePeriodicReview(kind, shown, today);

  const changeKind = (next: PeriodKind) => {
    setKind(next);
    setPeriod(
      next === 'annual'
        ? periodOf('annual', today)
        : previousPeriod('monthly', periodOf('monthly', today)),
    );
  };

  return (
    <>
      <ScreenHeader title="Monthly & annual review" back={{ to: '/review', label: 'Review' }} sync>
        <p className="text-sm text-ink-muted">
          Step back from the weeks. Are you becoming who you set out to be?
        </p>
      </ScreenHeader>
      <div className="space-y-4">
        <ChoiceGroup legend="Review" value={kind} options={[...KINDS]} onChange={changeKind} />
        <div className="flex items-center justify-between gap-2">
          <Button variant="secondary" onClick={() => setPeriod(previousPeriod(kind, shown))}>
            Earlier
          </Button>
          <h2 className="text-center font-semibold" aria-live="polite">
            {periodLabel(kind, shown)}
          </h2>
          <Button
            variant="secondary"
            disabled={shown >= current}
            onClick={() => setPeriod(nextPeriod(kind, shown))}
          >
            Later
          </Button>
        </div>
        {!review.data ? (
          <LoadState error={review.error} onRetry={() => void review.refetch()} rows={3} />
        ) : (
          <ReviewBody
            key={`${review.data.kind}-${review.data.period}-${review.data.completedAt ?? 'draft'}`}
            review={review.data}
          />
        )}
      </div>
    </>
  );
}

const card = 'rounded-card border border-line bg-surface p-4';

function ReviewBody({ review }: { review: PeriodicReview }) {
  const online = useOnline();
  const toast = useToast();
  const saveDraft = useSavePeriodicDraft();
  const complete = useCompletePeriodicReview(review.kind, review.period);
  const locked = review.status === 'completed';
  const annual = review.kind === 'annual';

  const [text, setText] = useState({
    wins: review.reflection.wins,
    challenges: review.reflection.challenges,
    lessons: review.reflection.lessons,
    focus: review.reflection.focus,
  });
  const [rating, setRating] = useState<number | null>(review.reflection.rating);
  const [values, setValues] = useState(review.reflection.values.join(', '));
  const [answers, setAnswers] = useState(review.reflection.integrity);
  const [error, setError] = useState<string>();

  const parse = () =>
    PeriodReflectionSchema.safeParse({
      ...text,
      rating,
      values: values
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
      integrity: answers,
    });

  const submit = (finish: boolean) => {
    const parsed = parse();
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    const issues = finish ? completePeriodIssues(parsed.data) : [];
    if (issues[0]) return setError(issues[0]);
    setError(undefined);
    if (!finish) {
      saveDraft(review.kind, review.period, parsed.data);
      toast.show({ message: 'Draft saved' });
      return;
    }
    complete
      .mutateAsync({ reflection: parsed.data })
      .then(() => toast.show({ message: 'Review completed' }))
      .catch((failure: unknown) => toast.show({ message: serverErrorMessage(failure) }));
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit(false);
  };

  const answerOf = (identityId: string) => answers.find((item) => item.identityId === identityId);
  const setAnswer = (identityId: string, patch: { answer?: IntegrityAnswer; note?: string }) =>
    setAnswers((items) => {
      const existing = items.find((item) => item.identityId === identityId);
      const next = {
        identityId,
        answer: 'yes' as IntegrityAnswer,
        note: '',
        ...existing,
        ...patch,
      };
      return [...items.filter((item) => item.identityId !== identityId), next];
    });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {review.inProgress && (
        <Notice>
          {annual ? 'This year' : 'This month'} isn’t over yet: the numbers cover up to today.
        </Notice>
      )}
      {locked && <Notice>Completed. A finished review can’t be changed.</Notice>}
      <Summary review={review} />

      <section aria-labelledby="integrity-heading" className={card}>
        <h2 id="integrity-heading" className="font-semibold">
          Integrity report
        </h2>
        {review.stats.identities.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Write down who you want to become (an identity) and link habits to it, and this report
            will check your actions against it.
          </p>
        ) : (
          <ul className="mt-2 space-y-3">
            {review.stats.identities.map((identity) => (
              <li key={identity.identityId} className="rounded-xl bg-surface-muted p-3 text-sm">
                <p className="font-medium">{identity.statement}</p>
                <p className="text-ink-muted">
                  {ALIGNMENT_TEXT[identity.alignment]}: {identity.votes}{' '}
                  {identity.votes === 1 ? 'vote' : 'votes'}, {percentText(identity.rate)} of due
                  days
                </p>
                {annual && (
                  <fieldset disabled={locked} className="mt-2 space-y-2">
                    <ChoiceGroup
                      legend={`Did I live as “${identity.statement}”?`}
                      value={answerOf(identity.identityId)?.answer}
                      options={ANSWERS}
                      onChange={(answer) => setAnswer(identity.identityId, { answer })}
                    />
                    <TextField
                      label="Note (optional)"
                      value={answerOf(identity.identityId)?.note ?? ''}
                      onChange={(event) =>
                        setAnswer(identity.identityId, { note: event.target.value })
                      }
                    />
                  </fieldset>
                )}
              </li>
            ))}
          </ul>
        )}
        {annual && (
          <TextField
            className="mt-3"
            label="Core values"
            hint={`Up to ${VALUES_MAX}, separated by commas (each under ${VALUE_MAX} characters). Do your habits serve them?`}
            value={values}
            disabled={locked}
            onChange={(event) => setValues(event.target.value)}
          />
        )}
      </section>

      <section aria-label="Reflection" className={`${card} space-y-3`}>
        <fieldset disabled={locked} className="space-y-3">
          <TextAreaField
            label="What went well?"
            value={text.wins}
            onChange={(event) => setText({ ...text, wins: event.target.value })}
          />
          <TextAreaField
            label="What got in the way?"
            value={text.challenges}
            onChange={(event) => setText({ ...text, challenges: event.target.value })}
          />
          <TextAreaField
            label="What did you learn?"
            value={text.lessons}
            onChange={(event) => setText({ ...text, lessons: event.target.value })}
          />
          <TextAreaField
            label={annual ? 'My one focus for next year' : 'My one focus for next month'}
            value={text.focus}
            onChange={(event) => setText({ ...text, focus: event.target.value })}
          />
          <ChoiceGroup
            legend={annual ? 'Rate the year' : 'Rate the month'}
            value={rating ?? undefined}
            options={[1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) }))}
            onChange={setRating}
          />
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {!locked && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary">
              Save draft
            </Button>
            <Button busy={complete.isPending} disabled={!online} onClick={() => submit(true)}>
              Complete review
            </Button>
          </div>
        )}
        {!locked && !online && (
          <p className="text-xs text-ink-muted">
            Completing is available when online. You can save a draft now.
          </p>
        )}
      </section>
    </form>
  );
}

function Summary({ review }: { review: PeriodicReview }) {
  const { overall } = review.stats.insights;
  const { previousRate } = review.stats;
  const change =
    overall.rate !== null && previousRate !== null
      ? Math.round((overall.rate - previousRate) * 100)
      : null;
  const before = review.kind === 'annual' ? 'last year' : 'last month';
  return (
    <section aria-label="Summary" className={card}>
      <h2 className="font-semibold">The facts</h2>
      {overall.due === 0 ? (
        <p className="text-sm text-ink-muted">No habits were due in this period.</p>
      ) : (
        <>
          <p className="mt-1 text-3xl font-semibold">{percentText(overall.rate)}</p>
          <p className="text-sm text-ink-muted">
            {overall.completed} of {overall.due} due days completed
            {change === null
              ? '.'
              : change === 0
                ? `, the same as ${before}.`
                : `, ${change > 0 ? 'up' : 'down'} ${Math.abs(change)} points from ${before}.`}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {overall.full} full · {overall.minimum} minimum · {overall.slips}{' '}
            {overall.slips === 1 ? 'slip-up' : 'slip-ups'}
          </p>
        </>
      )}
    </section>
  );
}
