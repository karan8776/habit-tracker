import {
  designLinkForBehavior,
  SCORECARD_BEHAVIOR_MAX,
  SCORECARD_RATINGS,
  type ScorecardItem,
  ScorecardItemInputSchema,
  type ScorecardRating,
  summarizeScorecard,
} from '@habit/shared';
import { type FormEvent, useState } from 'react';
import { useOnline } from '../../api/online';
import { useScorecard, useScorecardActions } from '../../api/scorecard';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { EmptyState } from '../../components/EmptyState';
import { TrayArt } from '../../components/illustrations';
import { TrashIcon } from '../../components/icons';
import { Link } from '../../components/Link';
import { ScreenHeader } from '../../components/ScreenHeader';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/toast-context';
import { LoadState } from '../designer/LoadState';
import { serverErrorMessage } from '../settings/form-errors';

const SYMBOL: Record<ScorecardRating, string> = { positive: '+', negative: '−', neutral: '=' };
const MEANING: Record<ScorecardRating, string> = {
  positive: 'Good habit',
  negative: 'Bad habit',
  neutral: 'Neutral',
};
const RATING_OPTIONS = SCORECARD_RATINGS.map((value) => ({
  value,
  label: `${SYMBOL[value]} ${MEANING[value]}`,
}));
const TONE: Record<ScorecardRating, string> = {
  positive: 'bg-habit-green-soft text-ink',
  negative: 'bg-habit-red-soft text-ink',
  neutral: 'bg-surface-muted text-ink',
};

/**
 * `/habits/scorecard`: the Habits Scorecard (Atomic Habits ch. 4). List what you do in a normal
 * day and rate each behaviour + (good), − (bad) or = (neutral). The aim is only to notice: there
 * is no scoring of right and wrong, and nothing here is tracked.
 */
export function ScorecardPage() {
  const scorecard = useScorecard();
  const online = useOnline();

  return (
    <>
      <ScreenHeader title="Habits Scorecard" back={{ to: '/habits', label: 'Habits' }}>
        <p className="text-sm text-ink-muted">
          Before you change anything, notice what you already do. Write your day down, then rate
          each behaviour. Don’t judge: just be honest.
        </p>
      </ScreenHeader>
      <div className="space-y-4">
        <AddForm online={online} />
        {!scorecard.data ? (
          <LoadState error={scorecard.error} onRetry={() => void scorecard.refetch()} rows={2} />
        ) : (
          <ScorecardList items={scorecard.data} online={online} />
        )}
      </div>
    </>
  );
}

function AddForm({ online }: { online: boolean }) {
  const { add } = useScorecardActions();
  const toast = useToast();
  const [behavior, setBehavior] = useState('');
  const [timeOfDay, setTimeOfDay] = useState('');
  const [rating, setRating] = useState<ScorecardRating>('neutral');
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = ScorecardItemInputSchema.safeParse({ behavior, timeOfDay, rating });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    add.mutate(
      { id: crypto.randomUUID(), input: parsed.data },
      {
        onSuccess: () => {
          setBehavior('');
          setTimeOfDay('');
        },
        onError: (failure) => toast.show({ message: serverErrorMessage(failure) }),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-4 rounded-card border border-line bg-surface p-4 md:p-5"
    >
      <h2 className="text-base font-semibold">Add a behaviour</h2>
      <TextField
        label="What do you do?"
        placeholder="e.g. Check my phone as soon as I wake up"
        maxLength={SCORECARD_BEHAVIOR_MAX}
        value={behavior}
        onChange={(event) => setBehavior(event.target.value)}
        error={error}
      />
      <TextField
        label="Around what time? (optional)"
        type="time"
        value={timeOfDay}
        onChange={(event) => setTimeOfDay(event.target.value)}
      />
      <ChoiceGroup
        legend="How would you rate it?"
        value={rating}
        options={RATING_OPTIONS}
        onChange={setRating}
      />
      <Button type="submit" busy={add.isPending} disabled={!online}>
        Add to scorecard
      </Button>
      {!online && <p className="text-sm text-ink-muted">Available when online</p>}
    </form>
  );
}

function ScorecardList({ items, online }: { items: ScorecardItem[]; online: boolean }) {
  const { update, remove } = useScorecardActions();
  const toast = useToast();
  const summary = summarizeScorecard(items);
  const onError = (failure: unknown) => toast.show({ message: serverErrorMessage(failure) });

  if (items.length === 0) {
    return (
      <EmptyState art={<TrayArt />} title="Your scorecard is empty.">
        Start with the moment you wake up, and follow your day: what do you do, one thing at a time?
      </EmptyState>
    );
  }

  return (
    <section aria-label="Your scorecard" className="space-y-3">
      <p role="status" className="text-sm text-ink-muted">
        {summary.positive} good · {summary.negative} bad · {summary.neutral} neutral
        {summary.positivePercent !== null && ` (${summary.positivePercent}% good)`}
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-2 rounded-card border border-line bg-surface p-3 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.behavior}</p>
              {item.timeOfDay && <p className="text-xs text-ink-muted">{item.timeOfDay}</p>}
              <Link
                to={designLinkForBehavior(item)}
                aria-label={`${
                  item.rating === 'negative'
                    ? 'Design a habit to break it'
                    : 'Design a habit after it'
                }: ${item.behavior}`}
                className="press mt-1 inline-flex min-h-11 items-center text-sm font-medium text-brand underline underline-offset-4"
              >
                {item.rating === 'negative'
                  ? 'Design a habit to break it'
                  : 'Design a habit after it'}
              </Link>
            </div>
            <div role="group" aria-label={`Rating of ${item.behavior}`} className="flex gap-1.5">
              {SCORECARD_RATINGS.map((rating) => (
                <button
                  key={rating}
                  type="button"
                  aria-pressed={item.rating === rating}
                  aria-label={`${MEANING[rating]} (${SYMBOL[rating]}) for ${item.behavior}`}
                  disabled={!online}
                  onClick={() =>
                    item.rating === rating
                      ? undefined
                      : update.mutate({ id: item.id, patch: { rating } }, { onError })
                  }
                  className={`press grid size-11 place-items-center rounded-full border text-lg font-semibold disabled:opacity-50 ${
                    item.rating === rating
                      ? `${TONE[rating]} border-current`
                      : 'border-line text-ink-muted'
                  }`}
                >
                  {SYMBOL[rating]}
                </button>
              ))}
              <button
                type="button"
                aria-label={`Remove ${item.behavior}`}
                disabled={!online}
                onClick={() => remove.mutate(item.id, { onError })}
                className="press grid size-11 place-items-center rounded-full text-ink-muted hover:bg-surface-muted disabled:opacity-50"
              >
                <TrashIcon className="size-5" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
