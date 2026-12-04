import { MatchOutcome, MatchRules } from '@edgepong/contracts';
import { z } from 'zod';
import {
  commonFields,
  EpochMsField,
  LeagueIdField,
  MatchIdField,
  PlayerIdField,
} from '../shared/record-fields.js';

const outcomeFitsStatus = (m: { status: string; outcome: unknown }): boolean =>
  m.status === 'live' ? m.outcome === null : m.status !== 'finished' || m.outcome !== null;

/**
 * A match. `players` repeats `[a, b]` for the multi-entry `byPlayer` index. For a live match `status` and
 * `outcome` are the stored fold of its events (level 1, spec 4a §5.4); a live match has no outcome yet, a
 * finished one always has one, an abandoned one may have none.
 */
export const MatchRecord = z
  .strictObject({
    id: MatchIdField,
    ...commonFields,
    leagueId: LeagueIdField,
    a: PlayerIdField,
    b: PlayerIdField,
    players: z.tuple([PlayerIdField, PlayerIdField]).readonly(),
    rules: MatchRules,
    rated: z.boolean(),
    mode: z.enum(['live', 'after-the-fact']),
    status: z.enum(['live', 'finished', 'abandoned']),
    outcome: MatchOutcome.nullable(),
    playedAt: EpochMsField,
    /** MT-7: who confirmed the result, and when. */
    confirmation: z.strictObject({ by: PlayerIdField, at: EpochMsField }).readonly().nullable(),
    deletedAt: EpochMsField.nullable(),
  })
  .refine((m) => m.a !== m.b, { path: ['b'], message: 'a and b must differ' })
  .refine((m) => m.players[0] === m.a && m.players[1] === m.b, {
    path: ['players'],
    message: 'players must be [a, b]',
  })
  .refine(outcomeFitsStatus, { path: ['outcome'], message: 'outcome does not fit status' })
  .readonly();
export type MatchRecord = z.infer<typeof MatchRecord>;
