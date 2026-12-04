import { MatchRules } from '@edgepong/contracts';
import { z } from 'zod';
import { commonFields, LeagueIdField } from '../shared/record-fields.js';

const int = (min: number, max: number) => z.number().int().min(min).max(max);

/** Mirrors `EloParams` and the ranges of `validateEloParams` in `@edgepong/domain/rating`. */
export const EloParamsField = z
  .strictObject({
    initialRating: int(100, 3000),
    provisionalK: int(1, 100),
    provisionalMatches: int(0, 100),
    k: int(1, 100),
  })
  .readonly();

export const LeagueRecord = z
  .strictObject({
    id: LeagueIdField,
    ...commonFields,
    name: z.string().min(1).max(60),
    defaultRules: MatchRules,
    rating: z.strictObject({ calculator: z.literal('elo'), params: EloParamsField }).readonly(),
    /** Archiving is not part of Phase 4a. */
    archivedAt: z.null(),
  })
  .readonly();
export type LeagueRecord = z.infer<typeof LeagueRecord>;
