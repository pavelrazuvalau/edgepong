import { MatchOutcome, MatchRules } from '@edgepong/contracts';
import { z } from 'zod';
import {
  commonFields,
  EpochMsField,
  FixtureIdField,
  LeagueIdField,
  MatchIdField,
  PlayerIdField,
  TournamentIdField,
} from '../shared/record-fields.js';

const outcomeFitsStatus = (m: { status: string; outcome: unknown }): boolean =>
  m.status === 'live' ? m.outcome === null : m.status !== 'finished' || m.outcome !== null;

/**
 * A match. `players` repeats `[a, b]` for the multi-entry `byPlayer` index. For a live match `status` and
 * `outcome` are the stored fold of its events (level 1, spec 4a §5.4); a live match has no outcome yet, a
 * finished one always has one, an abandoned one may have none. A voided match (spec 4b §4.1) keeps what it had,
 * an outcome or none. `tournament` links the match to the fixture it plays (null for a league match; the
 * `byTournament` index skips it). `endedAt` is when the match reached its outcome — the finishing batch's time
 * for a live match, `playedAt` for one entered after the fact — null exactly while it has none; corrections and
 * voids keep it (it orders event disqualifications, TR-12). Only a tournament match (`tournament` set) is `voided`.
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
    status: z.enum(['live', 'finished', 'abandoned', 'voided']),
    outcome: MatchOutcome.nullable(),
    playedAt: EpochMsField,
    endedAt: EpochMsField.nullable(),
    /** MT-7: who confirmed the result, and when. */
    confirmation: z.strictObject({ by: PlayerIdField, at: EpochMsField }).readonly().nullable(),
    deletedAt: EpochMsField.nullable(),
    tournament: z
      .strictObject({ tournamentId: TournamentIdField, fixtureId: FixtureIdField })
      .readonly()
      .nullable(),
  })
  .refine((m) => m.a !== m.b, { path: ['b'], message: 'a and b must differ' })
  .refine((m) => m.players[0] === m.a && m.players[1] === m.b, {
    path: ['players'],
    message: 'players must be [a, b]',
  })
  .refine(outcomeFitsStatus, { path: ['outcome'], message: 'outcome does not fit status' })
  .refine((m) => (m.outcome === null) === (m.endedAt === null), {
    path: ['endedAt'],
    message: 'endedAt is set exactly when there is an outcome',
  })
  // Only the tournament flow voids a match (TR-11); a league match is deleted instead.
  .refine((m) => m.status !== 'voided' || m.tournament !== null, {
    path: ['status'],
    message: 'only a tournament match is voided',
  })
  .readonly();
export type MatchRecord = z.infer<typeof MatchRecord>;
