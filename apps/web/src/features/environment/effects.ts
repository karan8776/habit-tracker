import type { EnvironmentCueEffect } from '@habit/shared';

/** A cue's effect is shown as a symbol and a word, never colour alone. */
export const EFFECT_SYMBOL: Record<EnvironmentCueEffect, string> = { helps: '+', hurts: '−' };
export const EFFECT_LABEL: Record<EnvironmentCueEffect, string> = {
  helps: 'Helps',
  hurts: 'Hurts',
};
