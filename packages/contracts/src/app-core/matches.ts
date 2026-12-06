import { z } from 'zod';
import { GameScore, MatchOutcome } from '../matches/match-outcome.js';
import { MatchRules } from '../matches/match-rules.js';
import { ScoreEvent } from '../matches/score-event.js';
import { plainObject } from './plain-object.js';

const Side = z.enum(['A', 'B']);
const id = z.string().min(1);
/**
 * Mirrors `UUID_V7` in `@edgepong/domain` (the contracts cannot import it): lower-case only, as ids are stored.
 * app-core's `contracts-compat.spec.ts` proves both accept the same ids.
 */
const uuidV7 = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, {
    message: 'expected a lower-case UUID v7',
  });
const epochMs = z.number().int().nonnegative();
/** MT-7: the acting player confirms the result; required while either player has no account. */
const confirmation = z.strictObject({ confirmed: z.literal(true) }).optional();
const bySide = <T extends z.ZodType>(value: T) => z.strictObject({ A: value, B: value }).readonly();

/**
 * A live match (MT-1) between two active members of the league. `rules` default to the league's default rules;
 * given rules are judged by the domain (`RULES_INVALID { field }`). `rated: false` is a friendly match.
 */
export const StartMatchInput = z.strictObject({
  leagueId: id,
  a: id,
  b: id,
  rules: plainObject<MatchRules>().optional(),
  rated: z.boolean().default(true),
  firstServer: Side,
  leftSide: Side,
});
export type StartMatchInput = z.infer<typeof StartMatchInput>;

/**
 * Score events of a live match (LV-1, LV-2, LV-9). `eventId` is the scorer's idempotency key: an id already
 * stored for the match with the same event is acknowledged, not applied again. One id twice in a batch, an id
 * resent with another event (`events.<i>`, `conflicting-resend`) and an id stored for another match
 * (`events.<i>.eventId`, `duplicate`) are `VALIDATION_FAILED`. The batch that ends the match must carry
 * `confirmation` (MT-7).
 */
export const AppendEventsInput = z.strictObject({
  matchId: id,
  events: z
    .array(z.strictObject({ eventId: uuidV7, event: ScoreEvent }))
    .min(1)
    .max(100)
    .superRefine((events, ctx) => {
      const seen = new Set<string>();
      for (const [i, e] of events.entries()) {
        if (seen.has(e.eventId)) {
          ctx.addIssue({
            code: 'custom',
            path: [i, 'eventId'],
            message: 'eventId repeats in the batch',
          });
        }
        seen.add(e.eventId);
      }
    }),
  confirmation,
});
export type AppendEventsInput = z.infer<typeof AppendEventsInput>;

const CardStatus = z
  .strictObject({
    warned: z.boolean(),
    yellowReds: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    penaltyPointsAwarded: z.number().int().nonnegative(),
  })
  .readonly();

/** The folded state of a match in play: the shape of the domain's `InProgressState`. */
export const LiveMatchState = z
  .strictObject({
    status: z.literal('in-progress'),
    rules: MatchRules,
    games: z.array(GameScore).readonly(),
    current: GameScore,
    gamesWon: bySide(z.number().int().nonnegative()),
    gamePoint: Side.nullable(),
    matchPoint: Side.nullable(),
    isDecidingGame: z.boolean(),
    timeoutsUsed: bySide(z.boolean()),
    cards: bySide(CardStatus),
    suspendedBy: Side.nullable(),
    expedite: z.boolean(),
    server: Side,
    receiver: Side,
    leftEnd: Side,
    winner: z.null(),
    outcome: z.null(),
  })
  .readonly();
export type LiveMatchState = z.infer<typeof LiveMatchState>;

/**
 * A match as shown. `state` is present only while the match is live; `confirmation` names who confirmed the
 * result and when (MT-7); `endedAt` is when it reached its outcome (null without one), kept by corrections. `tournament` links a tournament match to the fixture it plays (null for a league
 * match; MT-5: tournament matches are part of league history). `rated` is whether the match is meant to count for
 * the rating: false for a friendly and for a `voided` match (TR-11; only a tournament match is voided), which keeps what it had but left the rating
 * for good; `matches.list` filters on this same value.
 */
export const MatchView = z
  .strictObject({
    id: z.string(),
    leagueId: id,
    a: z.string(),
    b: z.string(),
    rules: MatchRules,
    rated: z.boolean(),
    mode: z.enum(['live', 'after-the-fact']),
    status: z.enum(['live', 'finished', 'abandoned', 'voided']),
    outcome: MatchOutcome.nullable(),
    playedAt: z.number().int().nonnegative(),
    endedAt: z.number().int().nonnegative().nullable(),
    confirmation: z
      .strictObject({ by: z.string(), at: z.number().int().nonnegative() })
      .readonly()
      .nullable(),
    tournament: z.strictObject({ tournamentId: id, fixtureId: id }).readonly().nullable(),
    state: LiveMatchState.optional(),
  })
  .readonly();
export type MatchView = z.infer<typeof MatchView>;

/** `appended`: new events stored; `acknowledged`: events whose `eventId` was already stored. */
export const AppendEventsOutput = z
  .strictObject({
    appended: z.number().int().nonnegative(),
    acknowledged: z.number().int().nonnegative(),
    view: MatchView,
  })
  .readonly();
export type AppendEventsOutput = z.infer<typeof AppendEventsOutput>;

/**
 * A result entered after the fact (MT-2, MT-3) between two active members. `rules` default to the league's
 * default rules; the outcome is judged against them by the domain (`RESULT_INVALID { game, problem }`).
 * `rated` defaults to true (a friendly match says `rated: false`), `playedAt` (epoch ms) to now; `confirmation`
 * is MT-7.
 */
export const RecordResultInput = z.strictObject({
  leagueId: id,
  a: id,
  b: id,
  rules: plainObject<MatchRules>().optional(),
  rated: z.boolean().default(true),
  outcome: MatchOutcome,
  playedAt: epochMs.optional(),
  confirmation,
});
export type RecordResultInput = z.infer<typeof RecordResultInput>;

/**
 * Corrects the result of a finished or abandoned match (MT-4); the outcome kind may change. `reason` is kept
 * with a live match's log (`result.corrected`), never logged, and is required there (`VALIDATION_FAILED` on
 * `reason` without it); a match entered after the fact has no log to keep it in, so it is optional there.
 */
export const CorrectResultInput = z.strictObject({
  matchId: id,
  outcome: MatchOutcome,
  reason: z.string().trim().min(1).max(200).optional(),
  confirmation,
});
export type CorrectResultInput = z.infer<typeof CorrectResultInput>;

/** Makes a match rated or friendly after the fact (MT-3). */
export const SetRatedInput = z.strictObject({ matchId: id, rated: z.boolean() });
export type SetRatedInput = z.infer<typeof SetRatedInput>;

/** Deletes a match in any status (MT-4): it leaves the history and the rating. */
export const DeleteMatchInput = z.strictObject({ matchId: id });
export type DeleteMatchInput = z.infer<typeof DeleteMatchInput>;

export const GetMatchInput = z.strictObject({ matchId: id });
export type GetMatchInput = z.infer<typeof GetMatchInput>;

/**
 * A page of match history (MT-5), deleted matches excluded, newest first (`playedAt` desc, then id desc): of a
 * league, or of one player across every league when only `playerId` is given — at least one of `leagueId` and
 * `playerId` is required. Filters: `playerId` (either side), `rated` (as `MatchView.rated`: a voided match is not), and the period `from`…`to` — both bounds
 * inclusive, on `playedAt` (epoch ms). `before` is the cursor: the id of the last match of the previous page.
 */
export const ListMatchesInput = z
  .strictObject({
    leagueId: id.optional(),
    playerId: id.optional(),
    rated: z.boolean().optional(),
    from: epochMs.optional(),
    to: epochMs.optional(),
    limit: z.number().int().min(1).max(200).default(50),
    before: id.optional(),
  })
  .refine((i) => i.leagueId !== undefined || i.playerId !== undefined, {
    path: ['leagueId'],
    message: 'give a leagueId, a playerId or both',
  })
  .refine((i) => i.from === undefined || i.to === undefined || i.from <= i.to, {
    path: ['from'],
    message: 'from must not be after to',
  });
export type ListMatchesInput = z.infer<typeof ListMatchesInput>;

/** `next`: the cursor (`before`) of the following page, or null when this page is the last. */
export const MatchPage = z
  .strictObject({ matches: z.array(MatchView).readonly(), next: z.string().nullable() })
  .readonly();
export type MatchPage = z.infer<typeof MatchPage>;
