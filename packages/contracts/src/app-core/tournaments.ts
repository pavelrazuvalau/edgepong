import { z } from 'zod';
import { MatchOutcome } from '../matches/match-outcome.js';
import { IsoDate } from './iso-date.js';
import { plainObject } from './plain-object.js';

const Side = z.enum(['A', 'B']);
const id = z.string().min(1);
const epochMs = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
/** MT-7: the acting player confirms the result; required while either player has no account. */
const confirmation = z.strictObject({ confirmed: z.literal(true) }).optional();
const name = z.string().trim().min(1).max(60);
/** A fixture id is minted by the format that owns the stage; only its shape is checked here. */
const fixtureId = z.string().min(1).max(64);
export const FixtureId = fixtureId;
export type FixtureId = z.infer<typeof FixtureId>;
const stageId = z
  .string()
  .min(1)
  .max(16)
  .regex(/^[a-z][a-z0-9]*$/, { message: 'expected a lower-case stage id' });

/**
 * The stages of a tournament (TR-4). `config` is judged by the stage's format in the domain
 * (`PLAN_INVALID { stageId, field }`), so only "is an object" is checked here. Compatibility with the domain's
 * `TournamentPlan` is proven by a type test in `app-core`.
 */
export const TournamentPlan = z
  .strictObject({
    stages: z
      .array(
        z.strictObject({
          stageId,
          formatId: z.string().min(1).max(64),
          config: plainObject<Readonly<Record<string, unknown>>>(),
          advance: z
            .strictObject({
              kind: z.literal('top-per-group'),
              count: z.number().int().min(1),
            })
            .optional(),
        }),
      )
      .min(1)
      .max(4),
  })
  .readonly();
export type TournamentPlan = z.infer<typeof TournamentPlan>;

/** A draft tournament in a league (TR-1). Dates are calendar days (`IsoDate`). */
export const CreateTournamentInput = z.strictObject({
  leagueId: id,
  name,
  startsOn: IsoDate.optional(),
  endsOn: IsoDate.optional(),
  rated: z.boolean(),
  plan: TournamentPlan,
});
export type CreateTournamentInput = z.infer<typeof CreateTournamentInput>;

/** Changes a draft: the fields given replace the stored ones; a date given as null is cleared. */
export const UpdateTournamentInput = z.strictObject({
  tournamentId: id,
  name: name.optional(),
  startsOn: IsoDate.nullable().optional(),
  endsOn: IsoDate.nullable().optional(),
  rated: z.boolean().optional(),
  plan: TournamentPlan.optional(),
});
export type UpdateTournamentInput = z.infer<typeof UpdateTournamentInput>;

/** `tournaments.addEntry`, `removeEntry` and `withdraw` (TR-2, TR-10). */
export const TournamentEntryInput = z.strictObject({ tournamentId: id, playerId: id });
export type TournamentEntryInput = z.infer<typeof TournamentEntryInput>;

/** `undoDraw`, `cancel`, `delete` and `get`. */
export const TournamentIdInput = z.strictObject({ tournamentId: id });
export type TournamentIdInput = z.infer<typeof TournamentIdInput>;

export const ListTournamentsInput = z.strictObject({ leagueId: id });
export type ListTournamentsInput = z.infer<typeof ListTournamentsInput>;

/** TR-3. `order` (every entry once, best seed first) is required for `manual` and forbidden otherwise. */
export const DrawTournamentInput = z
  .strictObject({
    tournamentId: id,
    method: z.enum(['rating', 'manual', 'random']),
    order: z.array(id).min(1).max(512).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.method === 'manual' && input.order === undefined) {
      ctx.addIssue({ code: 'custom', path: ['order'], message: 'a manual draw needs an order' });
    }
    if (input.method !== 'manual' && input.order !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['order'],
        message: 'only a manual draw takes an order',
      });
    }
  });
export type DrawTournamentInput = z.infer<typeof DrawTournamentInput>;

/** TR-8: starts a live match for a pending fixture. */
export const FixtureMatchInput = z.strictObject({
  tournamentId: id,
  fixtureId,
  firstServer: Side,
  leftSide: Side,
});
export type FixtureMatchInput = z.infer<typeof FixtureMatchInput>;

/** A result entered after the fact for a pending fixture; `playedAt` (epoch ms) defaults to now. */
export const FixtureResultInput = z.strictObject({
  tournamentId: id,
  fixtureId,
  outcome: MatchOutcome,
  playedAt: epochMs.optional(),
  confirmation,
});
export type FixtureResultInput = z.infer<typeof FixtureResultInput>;

/** Voids the live match linked to a fixture; the fixture is pending again. */
export const VoidMatchInput = z.strictObject({ tournamentId: id, fixtureId });
export type VoidMatchInput = z.infer<typeof VoidMatchInput>;

/**
 * TR-11: corrects the result of a done fixture. When the correction would void later fixtures that already have
 * a result, they are listed in `confirmVoided` to go ahead (`CORRECTION_AFFECTS_BRACKET` otherwise).
 */
export const CorrectFixtureInput = z.strictObject({
  tournamentId: id,
  fixtureId,
  outcome: MatchOutcome,
  reason: z.string().trim().min(1).max(200),
  confirmation,
  confirmVoided: z.array(fixtureId).max(512).optional(),
});
export type CorrectFixtureInput = z.infer<typeof CorrectFixtureInput>;

const TournamentStatus = z.enum(['draft', 'drawn', 'cancelled']);

/** The identity of a tournament in a list; `version` is `"<tournament>.<history>"`. */
export const TournamentSummaryView = z
  .strictObject({
    id: z.string(),
    leagueId: id,
    name: z.string(),
    startsOn: z.string().nullable(),
    endsOn: z.string().nullable(),
    rated: z.boolean(),
    status: TournamentStatus,
    complete: z.boolean(),
    version: z.string(),
  })
  .readonly();
export type TournamentSummaryView = z.infer<typeof TournamentSummaryView>;

/** One side of a fixture: a player, a slot not yet decided by an earlier stage or fixture, or nobody (a bye). */
export const SideView = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('player'), playerId: z.string() }).readonly(),
  z
    .strictObject({
      kind: z.literal('slot'),
      stageId: z.string(),
      groupId: z.string().optional(),
      position: z.number().int(),
    })
    .readonly(),
  z.strictObject({ kind: z.literal('empty') }).readonly(),
]);
export type SideView = z.infer<typeof SideView>;

export const FixtureView = z
  .strictObject({
    id: fixtureId,
    round: z.number().int(),
    groupId: z.string().optional(),
    a: SideView,
    b: SideView,
    status: z.enum(['waiting', 'ready', 'bye', 'done']),
    outcome: MatchOutcome.nullable(),
    matchId: z.string().nullable(),
    matchStatus: z.enum(['live', 'finished', 'abandoned', 'voided']).nullable(),
    /** The result is derived from a withdrawal, not played. */
    derived: z.boolean(),
  })
  .readonly();
export type FixtureView = z.infer<typeof FixtureView>;

/**
 * `provisional`: the rank was decided by lot while its group is still incomplete. `disqualified` (TR-12): the entry
 * is out of the event by two match disqualifications, so this place is forfeited (shown empty); ranks are never
 * shifted. A withdrawal alone never sets it.
 */
export const StandingView = z
  .strictObject({
    playerId: z.string(),
    rank: z.number().int(),
    groupId: z.string().optional(),
    played: count,
    won: count,
    lost: count,
    matchPoints: count,
    gamesWon: count,
    gamesLost: count,
    pointsWon: count,
    pointsLost: count,
    decidedBy: z.enum(['matchPoints', 'headToHead', 'gameRatio', 'pointRatio', 'lot']).nullable(),
    provisional: z.boolean(),
    disqualified: z.boolean(),
  })
  .readonly();
export type StandingView = z.infer<typeof StandingView>;

const StageView = z
  .strictObject({
    stageId: z.string(),
    formatId: z.string(),
    fixtures: z.array(FixtureView).readonly(),
    /** The "next matches" (TR-8). */
    pending: z.array(fixtureId).readonly(),
    standings: z.array(StandingView).readonly(),
    drawNotes: z
      .strictObject({
        relaxed: z
          .array(
            z
              .strictObject({
                kind: z.enum(['separation', 'firstRound', 'byes']),
                level: z.number().int(),
                reason: z.enum(['impossible', 'budget']),
              })
              .readonly(),
          )
          .readonly(),
      })
      .readonly()
      .optional(),
  })
  .readonly();

/** Everything a tournament screen needs (spec 4b §5.5). Display names are not in it: the client joins players. */
export const TournamentView = z
  .strictObject({
    id: z.string(),
    leagueId: id,
    name: z.string(),
    startsOn: z.string().nullable(),
    endsOn: z.string().nullable(),
    rated: z.boolean(),
    status: TournamentStatus,
    complete: z.boolean(),
    version: z.string(),
    plan: TournamentPlan,
    entries: z
      .array(
        z
          .strictObject({
            playerId: z.string(),
            seed: z.number().int().nullable(),
            withdrawn: z.boolean(),
          })
          .readonly(),
      )
      .readonly(),
    stages: z.array(StageView).readonly(),
    finalStandings: z.array(StandingView).readonly(),
  })
  .readonly();
export type TournamentView = z.infer<typeof TournamentView>;
