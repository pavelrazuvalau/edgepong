import type { MatchId, PlayerId } from '@edgepong/domain';
import { z } from 'zod';
import {
  commonFields,
  LeagueIdField,
  MatchIdField,
  PlayerIdField,
} from '../shared/record-fields.js';

/** The id of the rating entry of `playerId` in `matchId`. */
export const ratingEntryId = (matchId: MatchId, playerId: PlayerId): string =>
  `${matchId}:${playerId}`;

/** Per match × player (level 2 projection, spec 4a §5.4). */
export const RatingEntryRecord = z
  .strictObject({
    id: z.string(),
    ...commonFields,
    leagueId: LeagueIdField,
    matchId: MatchIdField,
    playerId: PlayerIdField,
    before: z.number().int(),
    after: z.number().int(),
    delta: z.number().int(),
    k: z.number().int().positive(),
  })
  .refine((e) => e.id === ratingEntryId(e.matchId, e.playerId), {
    path: ['id'],
    message: 'id must be `${matchId}:${playerId}`',
  })
  .readonly();
export type RatingEntryRecord = z.infer<typeof RatingEntryRecord>;
