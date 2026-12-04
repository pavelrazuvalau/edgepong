import type { PlayerId } from '@edgepong/domain';
import { z } from 'zod';
import type { LeagueId } from '../shared/ids.js';
import { commonFields, LeagueIdField, PlayerIdField } from '../shared/record-fields.js';

/** The id of the standing of `playerId` in `leagueId`. */
export const ratingStandingId = (leagueId: LeagueId, playerId: PlayerId): string =>
  `${leagueId}:${playerId}`;

/** Per league × player: the current rating (level 2 projection, spec 4a §5.4). */
export const RatingStandingRecord = z
  .strictObject({
    id: z.string(),
    ...commonFields,
    leagueId: LeagueIdField,
    playerId: PlayerIdField,
    rating: z.number().int(),
    ratedMatches: z.number().int().nonnegative(),
  })
  .refine((s) => s.id === ratingStandingId(s.leagueId, s.playerId), {
    path: ['id'],
    message: 'id must be `${leagueId}:${playerId}`',
  })
  .readonly();
export type RatingStandingRecord = z.infer<typeof RatingStandingRecord>;
