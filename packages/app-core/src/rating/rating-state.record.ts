import { z } from 'zod';
import { commonFields, LeagueIdField } from '../shared/record-fields.js';

/**
 * Which history the stored projection of a league reflects (`id` = league id): stale when
 * `appliedHistoryVersion` differs from the league's `leagueHistory.version` or the params hash changed.
 */
export const RatingStateRecord = z
  .strictObject({
    id: LeagueIdField,
    ...commonFields,
    appliedHistoryVersion: z.number().int().nonnegative(),
    calculatorParamsHash: z.string().min(1),
  })
  .readonly();
export type RatingStateRecord = z.infer<typeof RatingStateRecord>;
