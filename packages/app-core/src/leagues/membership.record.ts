import { z } from 'zod';
import {
  commonFields,
  EpochMsField,
  LeagueIdField,
  MembershipIdField,
  PlayerIdField,
} from '../shared/record-fields.js';

/** One per league × player; removing sets `removedAt`, adding back clears it (spec 4a §7). */
export const MembershipRecord = z
  .strictObject({
    id: MembershipIdField,
    ...commonFields,
    leagueId: LeagueIdField,
    playerId: PlayerIdField,
    role: z.enum(['owner', 'organizer', 'player']),
    removedAt: EpochMsField.nullable(),
  })
  .readonly();
export type MembershipRecord = z.infer<typeof MembershipRecord>;
