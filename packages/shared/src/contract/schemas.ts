import { z } from 'zod';

/*
 * Habit Contract (docs/modules/06-contract.md): Atomic Habits ch. 17. A habit contract names a
 * commitment, a consequence if it is broken, and optionally a partner who holds the person to it.
 * One contract per habit; signing is an explicit act that stamps the date.
 */

export const CONTRACT_TEXT_MAX = 300;
export const CONTRACT_PARTNER_MAX = 80;

/** `PUT /habits/:habitId/contract` (create or replace: the contract is the habit's only one). */
export const ContractInputSchema = z.object({
  commitment: z
    .string({ error: 'What do you commit to?' })
    .trim()
    .min(1, 'What do you commit to?')
    .max(CONTRACT_TEXT_MAX, `Keep it under ${CONTRACT_TEXT_MAX} characters`),
  consequence: z
    .string({ error: 'What happens if you break it?' })
    .trim()
    .min(1, 'What happens if you break it?')
    .max(CONTRACT_TEXT_MAX, `Keep it under ${CONTRACT_TEXT_MAX} characters`),
  /** Who holds you to it. Optional. */
  partnerName: z
    .string()
    .trim()
    .max(CONTRACT_PARTNER_MAX, `Keep it under ${CONTRACT_PARTNER_MAX} characters`)
    .nullish()
    .transform((value) => value || null),
  /** Signing stamps the date (kept if it was already signed); unsigned clears it. */
  signed: z.boolean().default(false),
});
export type ContractInput = z.input<typeof ContractInputSchema>;
export type ContractData = z.output<typeof ContractInputSchema>;

export const HabitContractParamsSchema = z.object({
  habitId: z.uuid({ error: 'Expected a UUID' }),
});
export type HabitContractParams = z.infer<typeof HabitContractParamsSchema>;

export const HabitContractSchema = z.object({
  habitId: z.uuid(),
  commitment: z.string(),
  consequence: z.string(),
  partnerName: z.string().nullable(),
  signedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type HabitContract = z.infer<typeof HabitContractSchema>;

export const ContractListResponseSchema = z.object({ items: z.array(HabitContractSchema) });
export type ContractListResponse = z.infer<typeof ContractListResponseSchema>;

/* ---------- Pure rules ---------- */

/** The `signedAt` to store: kept when it stays signed, stamped when newly signed, cleared otherwise. */
export function nextSignedAt(
  previous: string | null | undefined,
  signed: boolean,
  now: Date,
): string | null {
  if (!signed) return null;
  return previous ?? now.toISOString();
}

/** The contract as plain text, for printing, copying or sharing. */
export function contractText(
  contract: Pick<HabitContract, 'commitment' | 'consequence' | 'partnerName' | 'signedAt'>,
  habitName: string,
): string {
  const lines = [
    `Habit contract: ${habitName}`,
    '',
    `I commit to: ${contract.commitment}`,
    `If I break it: ${contract.consequence}`,
  ];
  if (contract.partnerName) lines.push(`Held to account by: ${contract.partnerName}`);
  lines.push(
    '',
    contract.signedAt ? `Signed on ${contract.signedAt.slice(0, 10)}` : 'Not signed yet',
  );
  return lines.join('\n');
}
