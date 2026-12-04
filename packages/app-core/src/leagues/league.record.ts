import { EloParams, MatchRules } from '@edgepong/contracts';
import { z } from 'zod';
import { commonFields, LeagueIdField } from '../shared/record-fields.js';

export const LeagueRecord = z
  .strictObject({
    id: LeagueIdField,
    ...commonFields,
    name: z.string().min(1).max(60),
    defaultRules: MatchRules,
    /** `params` is the contracts' `EloParams` (its ranges mirror `validateEloParams` of the domain). */
    rating: z.strictObject({ calculator: z.literal('elo'), params: EloParams }).readonly(),
    /** Archiving is not part of Phase 4a. */
    archivedAt: z.null(),
  })
  .readonly();
export type LeagueRecord = z.infer<typeof LeagueRecord>;
