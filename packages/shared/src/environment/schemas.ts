import { z } from 'zod';
import { LocalDateSchema } from '../dates.js';
import { RecordIdParamsSchema } from '../designer/schemas.js';

/*
 * Environment audit (docs/modules/09-environment-audit.md): the awareness exercise from Atomic
 * Habits ch. 6, 7 and 9. The person lists the spaces they spend time in (places, screens, people),
 * notes the cues in each, marks whether a cue helps or hurts, and picks one change per cue.
 * Nothing is scheduled or tracked.
 */

export const ENVIRONMENT_SPACE_KINDS = ['place', 'screen', 'people'] as const;
export const EnvironmentSpaceKindSchema = z.enum(ENVIRONMENT_SPACE_KINDS, {
  error: 'Choose a place, a screen or people',
});
export type EnvironmentSpaceKind = z.infer<typeof EnvironmentSpaceKindSchema>;

export const ENVIRONMENT_CUE_EFFECTS = ['helps', 'hurts'] as const;
export const EnvironmentCueEffectSchema = z.enum(ENVIRONMENT_CUE_EFFECTS, {
  error: 'Does it help or hurt?',
});
export type EnvironmentCueEffect = z.infer<typeof EnvironmentCueEffectSchema>;

export const ENVIRONMENT_SPACE_NAME_MAX = 60;
export const ENVIRONMENT_CUE_TEXT_MAX = 120;
export const ENVIRONMENT_CUE_CHANGE_MAX = 120;
/** The most spaces one audit holds. */
export const ENVIRONMENT_MAX_SPACES = 20;
/** The most cues one space holds. */
export const ENVIRONMENT_MAX_CUES_PER_SPACE = 12;

const spaceName = z
  .string({ error: 'Name the space' })
  .trim()
  .min(1, 'Name the space')
  .max(ENVIRONMENT_SPACE_NAME_MAX, `Keep it under ${ENVIRONMENT_SPACE_NAME_MAX} characters`);

const cueText = z
  .string({ error: 'What is the cue?' })
  .trim()
  .min(1, 'What is the cue?')
  .max(ENVIRONMENT_CUE_TEXT_MAX, `Keep it under ${ENVIRONMENT_CUE_TEXT_MAX} characters`);

/** The change is optional; a blank one is no change. */
const cueChange = z
  .string()
  .trim()
  .max(ENVIRONMENT_CUE_CHANGE_MAX, `Keep it under ${ENVIRONMENT_CUE_CHANGE_MAX} characters`)
  .nullish()
  .transform((value) => value || null);

const hasChange = (patch: object) => Object.values(patch).some((value) => value !== undefined);

/** `PUT /environment/spaces/:id` (the client picks the id so a retry is idempotent). */
export const EnvironmentSpaceInputSchema = z.object({
  name: spaceName,
  kind: EnvironmentSpaceKindSchema,
});
export type EnvironmentSpaceInput = z.infer<typeof EnvironmentSpaceInputSchema>;

/** `PATCH /environment/spaces/:id`: only the changed fields. */
export const EnvironmentSpacePatchSchema = EnvironmentSpaceInputSchema.partial().refine(hasChange, {
  message: 'Nothing to update',
});
export type EnvironmentSpacePatch = z.infer<typeof EnvironmentSpacePatchSchema>;

/** `PUT /environment/cues/:id`. */
export const EnvironmentCueInputSchema = z.object({
  spaceId: z.uuid(),
  text: cueText,
  effect: EnvironmentCueEffectSchema,
  change: cueChange,
});
export type EnvironmentCueInput = z.infer<typeof EnvironmentCueInputSchema>;

/** `PATCH /environment/cues/:id`: `change: null` clears the change (and so its done date). */
export const EnvironmentCuePatchSchema = z
  .object({
    text: cueText.optional(),
    effect: EnvironmentCueEffectSchema.optional(),
    change: cueChange.optional(),
    changeDoneOn: LocalDateSchema.nullable().optional(),
  })
  .refine(hasChange, { message: 'Nothing to update' });
export type EnvironmentCuePatch = z.infer<typeof EnvironmentCuePatchSchema>;

/** `PUT /environment/spaces/order`. */
export const EnvironmentOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) });
export type EnvironmentOrder = z.infer<typeof EnvironmentOrderSchema>;

export const EnvironmentCueSchema = z.object({
  id: z.uuid(),
  spaceId: z.uuid(),
  text: z.string(),
  effect: EnvironmentCueEffectSchema,
  change: z.string().nullable(),
  changeDoneOn: LocalDateSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type EnvironmentCue = z.infer<typeof EnvironmentCueSchema>;

export const EnvironmentSpaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: EnvironmentSpaceKindSchema,
  sortOrder: z.number().int(),
  cues: z.array(EnvironmentCueSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type EnvironmentSpace = z.infer<typeof EnvironmentSpaceSchema>;

export const EnvironmentResponseSchema = z.object({ spaces: z.array(EnvironmentSpaceSchema) });
export type EnvironmentResponse = z.infer<typeof EnvironmentResponseSchema>;

export { RecordIdParamsSchema };
