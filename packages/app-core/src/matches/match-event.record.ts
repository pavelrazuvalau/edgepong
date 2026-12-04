import { ScoreEvent } from '@edgepong/contracts';
import { z } from 'zod';
import {
  commonFields,
  EpochMsField,
  EventIdField,
  MatchIdField,
  RecordIdField,
} from '../shared/record-fields.js';

/** One entry of a live match's append-only log (level 0): `seq` is gapless per match, `eventId` unique. */
export const MatchEventRecord = z
  .strictObject({
    id: RecordIdField,
    ...commonFields,
    matchId: MatchIdField,
    seq: z.number().int().positive(),
    eventId: EventIdField,
    event: ScoreEvent,
    recordedAt: EpochMsField,
  })
  .readonly();
export type MatchEventRecord = z.infer<typeof MatchEventRecord>;
