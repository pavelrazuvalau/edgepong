import { z } from 'zod';
import { commonFields, LeagueIdField } from '../shared/record-fields.js';

/**
 * The rating watermark of a league: `id` is the league id and `version` is bumped by every change to a rated
 * match of the league (spec 4a §5.3). Owned by `matches`, so recording a result never touches a `leagues` record.
 */
export const LeagueHistoryRecord = z
  .strictObject({
    id: LeagueIdField,
    ...commonFields,
  })
  .readonly();
export type LeagueHistoryRecord = z.infer<typeof LeagueHistoryRecord>;
