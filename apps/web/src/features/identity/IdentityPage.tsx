import {
  type HabitOverview,
  habitOverview,
  type Identity,
  identityVotes,
  type Weekday,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useSettings } from '../../api/account';
import { useDesignerActions, useHabits, useIdentities } from '../../api/designer';
import { useEntries } from '../../api/tracker';
import { ActionSheet, type SheetAction } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Card } from '../../components/Card';
import { FlowLayout } from '../../components/FlowLayout';
import {
  ArchiveIcon,
  IdentityIcon,
  MoreIcon,
  NoteIcon,
  RestoreIcon,
  TrashIcon,
} from '../../components/icons';
import { Notice } from '../../components/Notice';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { useToday } from '../../lib/useToday';
import { votesText } from '../designer/habit-list';
import { HabitListCard } from '../designer/HabitListCard';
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

/** Each opening of a sheet gets its own key, so one reopened while the last leaves is new. */
const sheetKey = () => crypto.randomUUID();

/**
 * `/identities/:id` (HD-1, docs/08-mobile-app-experience.md §4.5): the same hero as a habit's
 * page (in the brand colour), with why it matters, the goal and its votes; ⋯ for Edit · Archive /
 * Restore (editing stays inline, under the hero); and the habits that vote for it, as cards like
 * on Habits (their last 7 days and consistency). Each card opens its habit.
 */
export function IdentityPage() {
  const { id } = useParams();
  const identities = useIdentities();
  const habits = useHabits();
  const entries = useEntries();
  const today = useToday();
  const weekStartsOn: Weekday = useSettings().data?.weekStartsOn ?? 1;
  const actions = useDesignerActions();
  /** The identity as it was when editing started: its version is the edit's If-Match. */
  const [editing, setEditing] = useState<Identity>();
  const [menu, setMenu] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<string | null>(null);

  const linked = useMemo(
    () => habits.data?.filter((habit) => habit.identityId === id) ?? [],
    [habits.data, id],
  );
  const overviews = useMemo(() => {
    const map = new Map<string, HabitOverview>();
    if (!entries.data) return map;
    for (const habit of linked) {
      map.set(habit.id, habitOverview(habit, entries.data, { today, weekStartsOn }));
    }
    return map;
  }, [linked, entries.data, today, weekStartsOn]);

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

  const archived = identity.status === 'archived';
  const votes = entries.data
    ? (identityVotes(habits.data, entries.data).find((item) => item.identityId === identity.id)
        ?.votes ?? 0)
    : undefined;
  const menuActions: SheetAction[] = [
    ...(archived
      ? []
      : [
          {
            label: 'Edit',
            detail: 'The statement, why it matters and the goal',
            icon: <NoteIcon />,
            onSelect: () => {
              setEditing(identity);
              setMenu(null);
            },
          },
        ]),
    archived
      ? {
          label: 'Restore',
          detail: 'Back in the Designer’s choices',
          icon: <RestoreIcon />,
          onSelect: () => {
            actions.setIdentityStatus(identity, 'active');
            setMenu(null);
          },
        }
      : {
          label: 'Archive',
          detail: 'Its habits keep going, and nothing is deleted',
          icon: <ArchiveIcon />,
          onSelect: () => {
            setMenu(null);
            setConfirmArchive(sheetKey());
          },
        },
  ];

  return (
    <>
      <ScreenHeader
        title={identity.statement}
        back={back}
        sync
        hero={{ tint: 'var(--brand)', icon: <IdentityIcon className="size-7 text-brand" /> }}
        actions={
          <button
            type="button"
            aria-label={`More options for ${identity.statement}`}
            aria-haspopup="dialog"
            onClick={() => setMenu(sheetKey())}
            className="press grid size-11 place-items-center rounded-full text-brand hover:bg-brand-soft"
          >
            <MoreIcon className="size-6" />
          </button>
        }
      >
        <div className="space-y-1">
          {identity.why && <p>{identity.why}</p>}
          {identity.goal && <p className="text-sm">Goal: {identity.goal}</p>}
          <p className="text-sm text-ink/75">
            {[
              votes !== undefined && votesText(votes),
              `${linked.length} habit${linked.length === 1 ? '' : 's'}`,
              archived && 'Archived',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </ScreenHeader>

      <div className="space-y-6">
        {archived && (
          <div className="flex items-center gap-3 rounded-card border border-line bg-surface py-2 pr-2 pl-4">
            <p className="min-w-0 flex-1 text-sm text-ink-muted">
              Archived: its habits keep going, and nothing is deleted.
            </p>
            <Button
              variant="secondary"
              onClick={() => actions.setIdentityStatus(identity, 'active')}
            >
              Restore
            </Button>
          </div>
        )}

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
          !archived && (
            <ButtonLink to={`/habits/new?identity=${identity.id}`} className="w-full sm:w-auto">
              Design a habit for it
            </ButtonLink>
          )
        )}

        <section aria-labelledby="identity-habits-heading">
          <div className="mb-2 pl-1">
            <h2
              id="identity-habits-heading"
              className="text-xs font-semibold tracking-wide text-ink-muted uppercase"
            >
              Habits that vote for it
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Each completion of these habits is a vote for this identity.
            </p>
          </div>
          {linked.length === 0 ? (
            <p className="rounded-card border border-dashed border-line px-4 py-3 text-sm text-ink-muted">
              No habits yet. Every habit you add here is a vote for this identity: small votes add
              up.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {linked.map((habit) => (
                <li key={habit.id}>
                  <HabitListCard
                    habit={habit}
                    habits={habits.data}
                    weekStartsOn={weekStartsOn}
                    today={today}
                    overview={overviews.get(habit.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <AnimatePresence>
        {menu && (
          <ActionSheet
            key={menu}
            title={identity.statement}
            actions={menuActions}
            onClose={() => setMenu(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmArchive && (
          <ActionSheet
            key={confirmArchive}
            title={`Archive “${identity.statement}”?`}
            description="Its habits keep going, and nothing is deleted. You can restore it any time."
            actions={[
              {
                label: 'Archive identity',
                icon: <ArchiveIcon />,
                onSelect: () => {
                  actions.setIdentityStatus(identity, 'archived');
                  setConfirmArchive(null);
                },
              },
            ]}
            onClose={() => setConfirmArchive(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
