import { type Identity, type Weekday } from '@habit/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabits, useIdentities } from '../../api/designer';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { PageHeader } from '../../components/PageHeader';
import { SyncStatus } from '../../components/SyncStatus';
import { HabitSummary } from '../designer/HabitSummary';
import { LoadState } from '../designer/LoadState';
import { IdentityForm } from './IdentityForm';

const back = (
  <Link to="/habits" className="press text-brand underline-offset-4 hover:underline">
    ← Habits
  </Link>
);

/** `/identities/new`. */
export function NewIdentityPage() {
  const actions = useDesignerActions();
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="New identity" eyebrow={back}>
        <p>
          “Every action you take is a vote for the type of person you wish to become.” Start with
          who, then design the habits that vote for it.
        </p>
      </PageHeader>
      <Card title="Who do you want to become?">
        <IdentityForm
          submitLabel="Save identity"
          onSubmit={(input) => {
            const id = actions.createIdentity(input);
            void navigate(`/identities/${id}`, { state: { saved: true } });
          }}
        />
      </Card>
    </>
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

  if (!identities.data || !habits.data) {
    return (
      <>
        <PageHeader title="Identity" eyebrow={back} />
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
        <PageHeader title="Identity not found" eyebrow={back} />
        <Notice tone="info">This identity doesn’t exist, or belongs to another account.</Notice>
      </>
    );
  }

  const linked = habits.data.filter((habit) => habit.identityId === identity.id);
  const archived = identity.status === 'archived';

  return (
    <>
      <PageHeader title={identity.statement} eyebrow={back} aside={<SyncStatus />}>
        {identity.why && <p>{identity.why}</p>}
        {identity.goal && <p className="mt-1 text-sm">Goal: {identity.goal}</p>}
        {archived && <p className="mt-1 text-sm font-medium">Archived</p>}
      </PageHeader>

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
              onClick={() => actions.setIdentityStatus(identity, archived ? 'active' : 'archived')}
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
    </>
  );
}
