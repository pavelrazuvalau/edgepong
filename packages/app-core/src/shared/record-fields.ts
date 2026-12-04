import { isUuidV7, type MatchId, type PlayerId } from '@edgepong/domain';
import { z } from 'zod';
import type { EventId, LeagueId, MembershipId } from './ids.js';

const uuidV7 = <T extends string>() =>
  z.custom<T>((v) => typeof v === 'string' && isUuidV7(v), { message: 'expected a UUID v7' });

export const PlayerIdField = uuidV7<PlayerId>();
export const MatchIdField = uuidV7<MatchId>();
export const LeagueIdField = uuidV7<LeagueId>();
export const MembershipIdField = uuidV7<MembershipId>();
export const EventIdField = uuidV7<EventId>();
/** A record id that has no brand of its own (e.g. a match event row). */
export const RecordIdField = uuidV7<string>();

/** Epoch milliseconds. */
export const EpochMsField = z.number().int().nonnegative();

/**
 * Fields every record carries besides `id` (spec 4a §5.1): `version` starts at 1 and is set by `ChangeSet.put`;
 * the timestamps come from the `Clock` port.
 */
export const commonFields = {
  version: z.number().int().positive(),
  createdAt: EpochMsField,
  updatedAt: EpochMsField,
};
