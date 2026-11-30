import { type Identity, type Weekday } from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabits, useIdentities } from '../../api/designer';
import { ActionSheet } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { FlowLayout } from '../../components/FlowLayout';
import { ArchiveIcon, TrashIcon } from '../../components/icons';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { HabitSummary } from '../designer/HabitSummary';
import { LoadState } from '../designer/LoadState';
import { IdentityForm } from './IdentityForm';

const back = { to: '/habits', label: 'Habits' };

/**
 * `/identities/new`: a full-screen flow, with Save in reach above the keyboard. × asks before
 * throwing away what was typed (there's no draft for an identity).
 */
export function NewIdentityPage() {
  const actions = useDesignerActions();
  const navigate = useAppNavigate();
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  return (
    <FlowLayout
      title="New identity"
      closeTo="/habits"
      onClose={(event) => {
        if (!dirty) return;
        event.preventDefault();
        setConfirmLeave(true);
      }}
    >
      <p className="text-ink-muted">
        “Every action you take is a vote for the type of person you wish to become.” Start with who,
        then design the habits that vote for it.
      </p>
      <section aria-labelledby="new-identity-heading" className="space-y-4">
        <h2 id="new-identity-heading" className="text-lg font-semibold">
          Who do you want to become?
        </h2>
        <IdentityForm
          submitLabel="Save identity"
          onDirtyChange={setDirty}
          onSubmit={(input) => {
            const id = actions.createIdentity(input);
            void navigate(`/identities/${id}`, { state: { saved: true } });
          }}
        />
      </section>

      <AnimatePresence>
        {confirmLeave && (
          <ActionSheet
            key="leave"
            title="Discard this identity?"
            description="What you wrote isn’t saved yet."
            actions={[
              {
                label: 'Discard',
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => {
                  setConfirmLeave(false);
                  void navigate('/habits');
                },
              },
            ]}
            cancelLabel="Keep writing"
            onClose={() => setConfirmLeave(false)}
          />
        )}
      </AnimatePresence>
    </FlowLayout>
  );
}

/** `/identities/:id`: the statement, its habits, and edit / archive (HD-1). */
export function IdentityPage() {
  const { id } = useParams();
  const identities = useIdentities();
  const habits = useHabits();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const actions = useDesignerActions();
  /** The identity as it was when editing started: its version is the edit's If-Match. */
  const [editing, setEditing] = useState<Identity>();
  const [confirmArchive, setConfirmArchive] = useState(false);

  if (!identities.data || !habits.data) {
    return (
      <>
        <ScreenHeader title="Identity" back={back} />
        <LoadState
          error={identities.error ?? habits.error}
          onRetry={() => void Promise.all([identities.refetch(), habits.refetch()])}
        />
      </>
    );
  }

  const identity = identities.data.find((item) => item.id === id);
  if (!identity) {
    return (
      <>
        <ScreenHeader title="Identity not found" back={back} />
        <Notice tone="info">This identity doesn’t exist, or belongs to another account.</Notice>
      </>
    );
  }

  const linked = habits.data.filter((habit) => habit.identityId === identity.id);
  const archived = identity.status === 'archived';

  return (
    <>
      <ScreenHeader title={identity.statement} back={back} sync>
        {identity.why && <p>{identity.why}</p>}
        {identity.goal && <p className="mt-1 text-sm">Goal: {identity.goal}</p>}
        {archived && <p className="mt-1 text-sm font-medium">Archived</p>}
      </ScreenHeader>

      <div className="space-y-6">
        {editing ? (
          <Card title="Edit identity">
            <IdentityForm
              initial={editing}
              submitLabel="Save changes"
              onCancel={() => setEditing(undefined)}
              onSubmit={(input) => {
                const changes = {
                  ...(input.statement !== editing.statement && { statement: input.statement }),
                  ...(input.why !== editing.why && { why: input.why }),
                  ...(input.goal !== editing.goal && { goal: input.goal }),
                };
                if (Object.keys(changes).length > 0) {
                  actions.updateIdentity(editing, changes, editing.version);
                }
                setEditing(undefined);
              }}
            />
          </Card>
        ) : (
          <div className="flex flex-wrap gap-2">
            {!archived && (
              <>
                <ButtonLink to={`/habits/new?identity=${identity.id}`}>
                  Design a habit for it
                </ButtonLink>
                <Button variant="secondary" onClick={() => setEditing(identity)}>
                  Edit
                </Button>
              </>
            )}
            <Button
              variant={archived ? 'primary' : 'ghost'}
              onClick={() =>
                archived ? actions.setIdentityStatus(identity, 'active') : setConfirmArchive(true)
              }
            >
              {archived ? 'Restore' : 'Archive'}
            </Button>
          </div>
        )}

        <Card
          title="Habits that vote for it"
          description="Each completion of these habits is a vote for this identity."
        >
          {linked.length === 0 ? (
            <p className="text-sm text-ink-muted">No habits yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {linked.map((habit) => (
                <li key={habit.id}>
                  <HabitSummary habit={habit} habits={habits.data} weekStartsOn={weekStartsOn} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <AnimatePresence>
        {confirmArchive && (
          <ActionSheet
            key="archive"
            title={`Archive “${identity.statement}”?`}
            description="Its habits keep going, and nothing is deleted. You can restore it any time."
            actions={[
              {
                label: 'Archive identity',
                icon: <ArchiveIcon />,
                onSelect: () => {
                  actions.setIdentityStatus(identity, 'archived');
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
