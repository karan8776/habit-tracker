import {
  CONTRACT_PARTNER_MAX,
  CONTRACT_TEXT_MAX,
  ContractInputSchema,
  contractText,
  type HabitContract,
} from '@habit/shared';
import { type FormEvent, useState } from 'react';
import { useParams } from 'react-router';
import { useContractActions, useContracts } from '../../api/contracts';
import { useHabit } from '../../api/designer';
import { useOnline } from '../../api/online';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/toast-context';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { LoadState } from '../designer/LoadState';
import { serverErrorMessage } from '../settings/form-errors';

/**
 * `/habits/:id/contract`: the habit contract (Atomic Habits ch. 17). Write what you commit to,
 * what you owe if you break it and, if you like, who holds you to it. Signing stamps the date;
 * a signed contract can be printed, copied or shared.
 */
export function ContractPage() {
  const { id } = useParams();
  const habit = useHabit(id);
  const contracts = useContracts();
  const back = { to: id ? `/habits/${id}#design` : '/habits', label: 'Habit' };

  const habitData = habit.data;
  if (!habitData || !contracts.data) {
    return (
      <>
        <ScreenHeader title="Habit contract" back={back} />
        <LoadState
          error={habit.error ?? contracts.error}
          onRetry={() => {
            void habit.refetch();
            void contracts.refetch();
          }}
          rows={2}
        />
      </>
    );
  }

  const contract = contracts.data.find((item) => item.habitId === habitData.id) ?? null;
  return (
    <>
      <ScreenHeader title="Habit contract" back={back}>
        <p className="text-sm text-ink-muted">
          Make the cost of skipping <span className="font-medium">{habitData.name}</span> visible.
          Put it in writing, and tell someone.
        </p>
      </ScreenHeader>
      <ContractForm
        // A fresh form when the saved contract changes under it.
        key={contract?.updatedAt ?? 'new'}
        habitId={habitData.id}
        habitName={habitData.name}
        contract={contract}
      />
    </>
  );
}

function ContractForm({
  habitId,
  habitName,
  contract,
}: {
  habitId: string;
  habitName: string;
  contract: HabitContract | null;
}) {
  const online = useOnline();
  const toast = useToast();
  const navigate = useAppNavigate();
  const { save, tearUp } = useContractActions(habitId);
  const [commitment, setCommitment] = useState(contract?.commitment ?? '');
  const [consequence, setConsequence] = useState(contract?.consequence ?? '');
  const [partnerName, setPartnerName] = useState(contract?.partnerName ?? '');
  const [errors, setErrors] = useState<{ commitment?: string; consequence?: string }>({});

  const submit = (signed: boolean) => {
    const parsed = ContractInputSchema.safeParse({
      commitment,
      consequence,
      partnerName,
      signed,
    });
    if (!parsed.success) {
      const message = (field: string) =>
        parsed.error.issues.find((issue) => issue.path[0] === field)?.message;
      setErrors({ commitment: message('commitment'), consequence: message('consequence') });
      return;
    }
    setErrors({});
    // The form is replaced when the saved contract changes, so follow up on the promise.
    save
      .mutateAsync(parsed.data)
      .then(() => toast.show({ message: signed ? 'Contract signed' : 'Contract saved' }))
      .catch((failure: unknown) => toast.show({ message: serverErrorMessage(failure) }));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // Enter keeps the contract as it stands: signed stays signed.
    submit(contract?.signedAt != null);
  };

  const dirty =
    commitment.trim() !== (contract?.commitment ?? '') ||
    consequence.trim() !== (contract?.consequence ?? '') ||
    partnerName.trim() !== (contract?.partnerName ?? '');

  return (
    <div className="space-y-4">
      <form
        onSubmit={onSubmit}
        noValidate
        className="space-y-4 rounded-card border border-line bg-surface p-4 md:p-5"
      >
        <TextAreaField
          label="I commit to"
          hint="Be specific: what, how often, by when."
          placeholder="e.g. Run three mornings a week, every week"
          rows={2}
          maxLength={CONTRACT_TEXT_MAX}
          value={commitment}
          onChange={(event) => setCommitment(event.target.value)}
          error={errors.commitment}
        />
        <TextAreaField
          label="If I break it"
          hint="A consequence you would actually feel."
          placeholder="e.g. I donate $20 to a cause I dislike"
          rows={2}
          maxLength={CONTRACT_TEXT_MAX}
          value={consequence}
          onChange={(event) => setConsequence(event.target.value)}
          error={errors.consequence}
        />
        <TextField
          label="Held to account by (optional)"
          hint="Someone who will ask how it is going."
          maxLength={CONTRACT_PARTNER_MAX}
          value={partnerName}
          onChange={(event) => setPartnerName(event.target.value)}
        />
        {contract?.signedAt ? (
          <Button type="submit" busy={save.isPending} disabled={!online || !dirty}>
            Save changes
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              busy={save.isPending}
              disabled={!online}
              onClick={() => submit(true)}
            >
              Sign the contract
            </Button>
            <Button
              type="submit"
              variant="secondary"
              busy={save.isPending}
              disabled={!online || !dirty}
            >
              Save draft
            </Button>
          </div>
        )}
        {!online && <p className="text-sm text-ink-muted">Available when online</p>}
      </form>

      {contract && (
        <>
          <ContractSheet habitName={habitName} contract={contract} />
          <div className="flex flex-wrap gap-2">
            <ShareButtons habitName={habitName} contract={contract} />
            <Button
              variant="ghost"
              disabled={!online}
              busy={tearUp.isPending}
              onClick={() =>
                void tearUp
                  .mutateAsync()
                  .then(() => {
                    toast.show({ message: 'Contract torn up' });
                    return navigate(`/habits/${habitId}#design`);
                  })
                  .catch((failure: unknown) => toast.show({ message: serverErrorMessage(failure) }))
              }
            >
              Tear up the contract
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** The contract as a page: what is printed. */
function ContractSheet({ habitName, contract }: { habitName: string; contract: HabitContract }) {
  return (
    <article
      aria-label="The contract"
      className="print-area space-y-3 rounded-card border border-line bg-surface-muted p-5"
    >
      <h2 className="text-lg font-semibold">Habit contract: {habitName}</h2>
      <p>
        <span className="font-medium">I commit to:</span> {contract.commitment}
      </p>
      <p>
        <span className="font-medium">If I break it:</span> {contract.consequence}
      </p>
      {contract.partnerName && (
        <p>
          <span className="font-medium">Held to account by:</span> {contract.partnerName}
        </p>
      )}
      <p className="text-sm text-ink-muted">
        {contract.signedAt
          ? `Signed on ${contract.signedAt.slice(0, 10)}`
          : 'Not signed yet: sign it to make it count.'}
      </p>
    </article>
  );
}

function ShareButtons({ habitName, contract }: { habitName: string; contract: HabitContract }) {
  const toast = useToast();
  const text = contractText(contract, habitName);
  const [problem, setProblem] = useState(false);

  const share = async () => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: `Habit contract: ${habitName}`, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.show({ message: 'Contract copied' });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setProblem(true);
    }
  };

  return (
    <>
      <Button variant="secondary" onClick={() => void share()}>
        {typeof navigator.share === 'function' ? 'Share' : 'Copy text'}
      </Button>
      <Button variant="secondary" onClick={() => window.print()}>
        Print
      </Button>
      {problem && (
        <div className="basis-full">
          <Notice tone="warning">Couldn’t share it from here. Use Print instead.</Notice>
        </div>
      )}
    </>
  );
}
