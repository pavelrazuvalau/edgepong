import { z } from 'zod';
import { commonFields, PlayerIdField } from '../shared/record-fields.js';

export const PlayerRecord = z
  .strictObject({
    id: PlayerIdField,
    ...commonFields,
    displayName: z
      .string()
      .min(1)
      .max(40)
      .refine((s) => s.trim() === s, 'must be trimmed'),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    initials: z.string().min(1).max(3),
    /** The bound account (ADR-0012). Always null in Phase 4a; widen when accounts bind (Phase 7/8). */
    accountId: z.null(),
  })
  .readonly();
export type PlayerRecord = z.infer<typeof PlayerRecord>;
