import { HabitSchema } from '@habit/shared';
import { z } from 'zod';
import { drafts } from '../../lib/drafts';
import { DesignerValuesSchema, STEP_IDS } from './designer-form';

/**
 * The wizard's draft (rule 7): saved on this device as the user types, so an interrupted design can
 * be resumed, even after a reload. One draft for a new habit, one per habit being edited.
 */
const DesignerDraftSchema = z.object({
  v: z.literal(1),
  step: z.enum(STEP_IDS).catch('identity'),
  values: DesignerValuesSchema,
  /** Furthest step reached (new habits can only jump back to steps already seen). */
  reached: z.number().int().min(0).catch(0),
  /** Editing: the version the edit started from, sent as If-Match. */
  baseVersion: z.number().int().positive().optional(),
  /** Editing: the habit as it was then, so only this device's changes are sent. */
  original: HabitSchema.optional().catch(undefined),
  /** The id of the identity being created with the habit, so retries reuse it. */
  newIdentityId: z.string().optional(),
});

export type DesignerDraft = z.infer<typeof DesignerDraftSchema>;

export const designerDraftKey = (userId: string, habitId?: string) =>
  `designer:${userId}:${habitId ?? 'new'}`;

export function loadDesignerDraft(key: string): DesignerDraft | undefined {
  const parsed = DesignerDraftSchema.safeParse(drafts.load(key));
  return parsed.success ? parsed.data : undefined;
}

export function saveDesignerDraft(key: string, draft: Omit<DesignerDraft, 'v'>): void {
  drafts.save(key, { v: 1, ...draft });
}

export function removeDesignerDraft(key: string): void {
  drafts.remove(key);
}
