import { z } from 'zod';
import { commonFields, TournamentIdField } from '../shared/record-fields.js';

/**
 * The match watermark of a tournament (spec 4b §4.1): `id` is the tournament id and `version` is bumped by every
 * change to a match linked to the tournament. Owned by `matches`, like `LeagueHistoryRecord`, so finishing a
 * tournament match never writes a `tournaments` record.
 */
export const TournamentHistoryRecord = z
  .strictObject({
    id: TournamentIdField,
    ...commonFields,
  })
  .readonly();
export type TournamentHistoryRecord = z.infer<typeof TournamentHistoryRecord>;
