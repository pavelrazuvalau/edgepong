import { z } from 'zod';
import {
  commonFields,
  EpochMsField,
  PlayerIdField,
  RecordIdField,
  TournamentIdField,
} from '../shared/record-fields.js';

/**
 * One player entered in a tournament (spec 4b §4.1, TR-2), one per `[tournamentId, playerId]`. `seed` (1 = best)
 * is set by the draw and null in a draft; `withdrawnAt` (TR-10) is set only after the draw, so only with a seed.
 */
export const TournamentEntryRecord = z
  .strictObject({
    id: RecordIdField,
    ...commonFields,
    tournamentId: TournamentIdField,
    playerId: PlayerIdField,
    seed: z.number().int().min(1).nullable(),
    withdrawnAt: EpochMsField.nullable(),
  })
  .refine((e) => e.withdrawnAt === null || e.seed !== null, {
    path: ['withdrawnAt'],
    message: 'only a drawn entry can be withdrawn',
  })
  .readonly();
export type TournamentEntryRecord = z.infer<typeof TournamentEntryRecord>;
