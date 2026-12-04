import { z } from 'zod';
import { GameScore, MatchOutcome } from '../matches/match-outcome.js';
import { MatchRules } from '../matches/match-rules.js';
import { ScoreEvent } from '../matches/score-event.js';
import { plainObject } from './plain-object.js';

const Side = z.enum(['A', 'B']);
const id = z.string().min(1);
/** Mirrors `UUID_V7` in `@edgepong/domain`: lower-case only, as ids are stored. */
const uuidV7 = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, {
    message: 'expected a lower-case UUID v7',
  });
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
 * stored for the match is acknowledged, not applied again; one id twice in a batch is invalid. The batch that
 * ends the match must carry `confirmation` (MT-7).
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
  confirmation: z.strictObject({ confirmed: z.literal(true) }).optional(),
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
 * result and when (MT-7).
 */
export const MatchView = z
  .strictObject({
    id: z.string(),
    leagueId: z.string(),
    a: z.string(),
    b: z.string(),
    rules: MatchRules,
    rated: z.boolean(),
    mode: z.enum(['live', 'after-the-fact']),
    status: z.enum(['live', 'finished', 'abandoned']),
    outcome: MatchOutcome.nullable(),
    playedAt: z.number().int().nonnegative(),
    confirmation: z
      .strictObject({ by: z.string(), at: z.number().int().nonnegative() })
      .readonly()
      .nullable(),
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
