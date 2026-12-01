import {
  type EnvironmentCue,
  type EnvironmentCueEffect,
  type EnvironmentCuePatch,
  type EnvironmentSpace,
  type EnvironmentSpaceKind,
} from './schemas.js';

/* ---------- Pure rules of the Environment audit ---------- */

/** Spaces in display order: by `sortOrder`, then oldest first. */
export function sortSpaces<T extends Pick<EnvironmentSpace, 'sortOrder' | 'createdAt' | 'id'>>(
  spaces: readonly T[],
): T[] {
  return [...spaces].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

/** Cues in the order they were added. */
export function sortCues<T extends Pick<EnvironmentCue, 'createdAt' | 'id'>>(
  cues: readonly T[],
): T[] {
  return [...cues].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

export interface EnvironmentSummary {
  spaces: number;
  cues: number;
  helps: number;
  hurts: number;
  changesDone: number;
  /** Cues with a change that isn't done yet. */
  changesToDo: number;
}

export function environmentSummary(
  spaces: readonly Pick<EnvironmentSpace, 'cues'>[],
): EnvironmentSummary {
  const cues = spaces.flatMap((space) => space.cues);
  const withChange = cues.filter((cue) => cue.change);
  const changesDone = withChange.filter((cue) => cue.changeDoneOn).length;
  return {
    spaces: spaces.length,
    cues: cues.length,
    helps: cues.filter((cue) => cue.effect === 'helps').length,
    hurts: cues.filter((cue) => cue.effect === 'hurts').length,
    changesDone,
    changesToDo: withChange.length - changesDone,
  };
}

type CueFields = Pick<EnvironmentCue, 'text' | 'effect' | 'change' | 'changeDoneOn'>;

/**
 * Applies a PATCH to a cue. Clearing the change also clears its done date, and a done date can't
 * be set on a cue with no change. The API and the web app's cache both use this.
 */
export function withCueChanges<T extends CueFields>(cue: T, patch: EnvironmentCuePatch): T {
  const change = patch.change !== undefined ? patch.change : cue.change;
  const requested = patch.changeDoneOn !== undefined ? patch.changeDoneOn : cue.changeDoneOn;
  return {
    ...cue,
    ...(patch.text !== undefined && { text: patch.text }),
    ...(patch.effect !== undefined && { effect: patch.effect }),
    change,
    changeDoneOn: change ? requested : null,
  };
}

/** Starter chips offered when adding a space. */
export const SPACE_STARTERS: Record<EnvironmentSpaceKind, readonly string[]> = {
  place: ['Bedroom', 'Desk', 'Kitchen', 'Living room'],
  screen: ['Phone home screen', 'Browser', 'TV', 'Email inbox'],
  people: ['Family', 'Friends', 'Colleagues'],
};

export const SPACE_KIND_LABEL: Record<EnvironmentSpaceKind, string> = {
  place: 'Place',
  screen: 'Screen',
  people: 'People',
};

/** The change field's hint depends on whether the cue helps or hurts (EA-3). */
export function cueChangePlaceholder(effect: EnvironmentCueEffect): string {
  return effect === 'helps' ? 'Make it more visible or easier' : 'Hide it, move it or add friction';
}

/**
 * The Designer link for turning a cue into a habit (EA-5). A cue that hurts starts a break habit,
 * with its change (or the cue itself, to reword) as "how will you hide the cue?"; a cue that helps
 * starts a build habit with the cue as the environment cue.
 */
export function designLinkForCue(cue: Pick<EnvironmentCue, 'text' | 'effect' | 'change'>): string {
  if (cue.effect === 'hurts') {
    const hide = cue.change ?? cue.text;
    return `/habits/new?kind=break&cue=${encodeURIComponent(hide)}`;
  }
  return `/habits/new?cue=${encodeURIComponent(cue.text)}`;
}
