import {
  designLinkForCue,
  ENVIRONMENT_MAX_CUES_PER_SPACE,
  ENVIRONMENT_MAX_SPACES,
  type EnvironmentCue,
  type EnvironmentSpace,
  environmentSummary,
  SPACE_KIND_LABEL,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useEnvironment, useEnvironmentActions } from '../../api/environment';
import { useOnline } from '../../api/online';
import { ActionSheet, type SheetAction } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  IdentityIcon,
  MoreIcon,
  NoteIcon,
  PlusIcon,
  TrashIcon,
} from '../../components/icons';
import { TrayArt } from '../../components/illustrations';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useToast } from '../../components/toast-context';
import { useToday } from '../../lib/useToday';
import { LoadState } from '../designer/LoadState';
import { serverErrorMessage } from '../settings/form-errors';
import { EFFECT_LABEL, EFFECT_SYMBOL } from './effects';
import { CueSheet, SpaceSheet } from './EnvironmentSheets';

const EFFECT_TONE: Record<EnvironmentCue['effect'], string> = {
  helps: 'bg-habit-green-soft text-ink',
  hurts: 'bg-habit-red-soft text-ink',
};

/** Each opening gets a new key, so a sheet that was closed slides away instead of vanishing. */
const sheetKey = () => crypto.randomUUID();

type Overlay =
  | { kind: 'space'; key: string; spaceId?: string }
  | { kind: 'cue'; key: string; spaceId: string; cueId?: string }
  | { kind: 'space-menu'; key: string; spaceId: string }
  | { kind: 'cue-menu'; key: string; spaceId: string; cueId: string }
  | { kind: 'confirm-remove'; key: string; spaceId: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * `/habits/environment`: the Environment audit (Atomic Habits ch. 6, 7 and 9). List the places,
 * screens and people around you, note the cues in each, say whether each one helps or hurts, and
 * pick one change. Like the Scorecard it is only about noticing: nothing is scheduled or tracked.
 */
export function EnvironmentPage() {
  const environment = useEnvironment();
  const online = useOnline();
  const [overlay, setOverlay] = useState<Overlay | null>(null);

  return (
    <>
      <ScreenHeader title="Environment audit" back={{ to: '/habits', label: 'Habits' }}>
        <p className="text-sm text-ink-muted">
          Your surroundings often matter more than your motivation. Make the cues of good habits
          obvious, hide the cues of bad ones, and spend time with people for whom your habit is
          normal.
        </p>
      </ScreenHeader>
      <div className="space-y-4">
        {!environment.data ? (
          <LoadState
            error={environment.error}
            onRetry={() => void environment.refetch()}
            rows={2}
          />
        ) : (
          <Audit
            spaces={environment.data}
            online={online}
            overlay={overlay}
            setOverlay={setOverlay}
          />
        )}
      </div>
    </>
  );
}

function Audit({
  spaces,
  online,
  overlay,
  setOverlay,
}: {
  spaces: EnvironmentSpace[];
  online: boolean;
  overlay: Overlay | null;
  setOverlay: (overlay: Overlay | null) => void;
}) {
  const { removeSpace, removeCue, reorderSpaces, updateCue } = useEnvironmentActions();
  const toast = useToast();
  const today = useToday();
  const summary = environmentSummary(spaces);
  const onError = (failure: unknown) => toast.show({ message: serverErrorMessage(failure) });
  const spaceOf = (id: string) => spaces.find((space) => space.id === id);

  const move = (spaceId: string, by: -1 | 1) => {
    const ids = spaces.map((space) => space.id);
    const from = ids.indexOf(spaceId);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    reorderSpaces.mutate(ids, { onError });
  };

  const spaceMenuActions = (space: EnvironmentSpace): SheetAction[] => {
    const index = spaces.indexOf(space);
    return [
      {
        label: 'Edit space',
        icon: <NoteIcon />,
        onSelect: () => setOverlay({ kind: 'space', key: sheetKey(), spaceId: space.id }),
      },
      ...(index > 0
        ? [
            {
              label: 'Move up',
              icon: <ArrowUpIcon />,
              onSelect: () => {
                move(space.id, -1);
                setOverlay(null);
              },
            },
          ]
        : []),
      ...(index < spaces.length - 1
        ? [
            {
              label: 'Move down',
              icon: <ArrowDownIcon />,
              onSelect: () => {
                move(space.id, 1);
                setOverlay(null);
              },
            },
          ]
        : []),
      {
        label: 'Remove space',
        icon: <TrashIcon />,
        destructive: true,
        onSelect: () => {
          if (space.cues.length > 0) {
            setOverlay({ kind: 'confirm-remove', key: sheetKey(), spaceId: space.id });
            return;
          }
          setOverlay(null);
          removeSpace.mutate(space.id, { onError });
        },
      },
    ];
  };

  const cueMenuActions = (space: EnvironmentSpace, cue: EnvironmentCue): SheetAction[] => [
    {
      label: 'Design a habit',
      detail:
        cue.effect === 'hurts' ? 'A habit to break, hiding this cue' : 'A habit that uses this cue',
      icon: <IdentityIcon />,
      to: designLinkForCue(cue),
    },
    {
      label: 'Edit cue',
      icon: <NoteIcon />,
      onSelect: () =>
        setOverlay({ kind: 'cue', key: sheetKey(), spaceId: space.id, cueId: cue.id }),
    },
    {
      // Removing a cue is final and doesn't ask first: it's only a note.
      label: 'Remove cue',
      icon: <TrashIcon />,
      destructive: true,
      onSelect: () => {
        setOverlay(null);
        removeCue.mutate({ id: cue.id, spaceId: space.id }, { onError });
      },
    },
  ];

  const close = () => setOverlay(null);
  const overlaySpace =
    overlay && 'spaceId' in overlay && overlay.spaceId ? spaceOf(overlay.spaceId) : undefined;
  const overlayCue =
    overlay && 'cueId' in overlay && overlay.cueId
      ? overlaySpace?.cues.find((cue) => cue.id === overlay.cueId)
      : undefined;

  return (
    <>
      <div className="space-y-2">
        <Button
          onClick={() => setOverlay({ kind: 'space', key: sheetKey() })}
          disabled={!online || spaces.length >= ENVIRONMENT_MAX_SPACES}
        >
          <PlusIcon className="size-5" /> Add a space
        </Button>
        {!online && <p className="text-sm text-ink-muted">Available when online</p>}
        {online && spaces.length >= ENVIRONMENT_MAX_SPACES && (
          <p className="text-sm text-ink-muted">
            An audit holds up to {ENVIRONMENT_MAX_SPACES} spaces.
          </p>
        )}
      </div>

      {spaces.length === 0 ? (
        <EmptyState art={<TrayArt />} title="Your audit is empty.">
          Start with the place you spend the most time in. What is in it that nudges you, for better
          or worse?
        </EmptyState>
      ) : (
        <section aria-label="Your environment" className="space-y-3">
          <p role="status" className="text-sm text-ink-muted">
            {plural(summary.spaces, 'space', 'spaces')} · {summary.helps} helping · {summary.hurts}{' '}
            hurting · {plural(summary.changesDone, 'change', 'changes')} done ·{' '}
            {summary.changesToDo} to do
          </p>
          <ul className="space-y-3">
            {spaces.map((space) => (
              <li key={space.id}>
                <section
                  aria-label={space.name}
                  className="space-y-3 rounded-card border border-line bg-surface p-4"
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-semibold">{space.name}</h2>
                      <p className="text-xs text-ink-muted">{SPACE_KIND_LABEL[space.kind]}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Actions for ${space.name}`}
                      disabled={!online}
                      onClick={() =>
                        setOverlay({ kind: 'space-menu', key: sheetKey(), spaceId: space.id })
                      }
                      className="press -mt-1 -mr-2 grid size-11 place-items-center rounded-full text-ink-muted hover:bg-surface-muted disabled:opacity-50"
                    >
                      <MoreIcon className="size-5" />
                    </button>
                  </div>

                  {space.cues.length > 0 && (
                    <ul className="space-y-2">
                      {space.cues.map((cue) => (
                        <li
                          key={cue.id}
                          className="flex items-start gap-2 rounded-xl bg-surface-muted p-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${EFFECT_TONE[cue.effect]}`}
                              >
                                {EFFECT_SYMBOL[cue.effect]} {EFFECT_LABEL[cue.effect]}
                              </span>
                              <span className="font-medium">{cue.text}</span>
                            </p>
                            {cue.change && (
                              <label className="flex min-h-11 items-center gap-2 text-sm">
                                <input
                                  type="checkbox"
                                  aria-label={`Done: ${cue.change}`}
                                  checked={cue.changeDoneOn !== null}
                                  disabled={!online}
                                  onChange={(event) =>
                                    updateCue.mutate(
                                      {
                                        id: cue.id,
                                        patch: {
                                          changeDoneOn: event.target.checked ? today : null,
                                        },
                                      },
                                      { onError },
                                    )
                                  }
                                  className="size-5 shrink-0 accent-brand"
                                />
                                <span className={cue.changeDoneOn ? 'text-ink-muted' : ''}>
                                  <span className="text-ink-muted">Change: </span>
                                  {cue.change}
                                  {cue.changeDoneOn && (
                                    <span className="text-ink-muted">
                                      {' '}
                                      · done {cue.changeDoneOn}
                                    </span>
                                  )}
                                </span>
                              </label>
                            )}
                          </div>
                          <button
                            type="button"
                            aria-label={`Actions for cue: ${cue.text}`}
                            disabled={!online}
                            onClick={() =>
                              setOverlay({
                                kind: 'cue-menu',
                                key: sheetKey(),
                                spaceId: space.id,
                                cueId: cue.id,
                              })
                            }
                            className="press -mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface disabled:opacity-50"
                          >
                            <MoreIcon className="size-5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Button
                    variant="secondary"
                    aria-label={`Add a cue to ${space.name}`}
                    disabled={!online || space.cues.length >= ENVIRONMENT_MAX_CUES_PER_SPACE}
                    onClick={() => setOverlay({ kind: 'cue', key: sheetKey(), spaceId: space.id })}
                  >
                    <PlusIcon className="size-5" /> Add a cue
                  </Button>
                  {space.cues.length >= ENVIRONMENT_MAX_CUES_PER_SPACE && (
                    <p className="text-sm text-ink-muted">
                      A space holds up to {ENVIRONMENT_MAX_CUES_PER_SPACE} cues.
                    </p>
                  )}
                </section>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AnimatePresence>
        {overlay?.kind === 'space' && (
          <SpaceSheet key={overlay.key} space={overlaySpace} onClose={close} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {overlay?.kind === 'cue' && overlaySpace && (
          <CueSheet key={overlay.key} space={overlaySpace} cue={overlayCue} onClose={close} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {overlay?.kind === 'space-menu' && overlaySpace && (
          <ActionSheet
            key={overlay.key}
            title={overlaySpace.name}
            actions={spaceMenuActions(overlaySpace)}
            onClose={close}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {overlay?.kind === 'cue-menu' && overlaySpace && overlayCue && (
          <ActionSheet
            key={overlay.key}
            title={overlayCue.text}
            actions={cueMenuActions(overlaySpace, overlayCue)}
            onClose={close}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {overlay?.kind === 'confirm-remove' && overlaySpace && (
          <ActionSheet
            key={overlay.key}
            title={`Remove “${overlaySpace.name}”?`}
            description={`Its ${plural(overlaySpace.cues.length, 'cue', 'cues')} will be removed too. This can’t be undone.`}
            actions={[
              {
                label: 'Remove space and cues',
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => {
                  setOverlay(null);
                  removeSpace.mutate(overlaySpace.id, { onError });
                },
              },
            ]}
            onClose={close}
          />
        )}
      </AnimatePresence>
    </>
  );
}
