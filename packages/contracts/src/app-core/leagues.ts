import { z } from 'zod';
import { MatchRules } from '../matches/match-rules.js';
import { PlayerView } from './players.js';

const name = z.string().trim().min(1).max(60);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

/** Elo parameters as stored and shown; the ranges mirror `validateEloParams` in `@edgepong/domain`. */
export const EloParams = z
  .strictObject({
    initialRating: int(100, 3000),
    provisionalK: int(1, 100),
    provisionalMatches: int(0, 100),
    k: int(1, 100),
  })
  .readonly();
export type EloParams = z.infer<typeof EloParams>;

/**
 * Rules and Elo parameters arrive as plain objects whose values the domain judges (`validateRules`,
 * `validateEloParams`), so a bad value is `RULES_INVALID` / `RATING_PARAMS_INVALID { field }` and not a
 * generic `VALIDATION_FAILED`. Only "is an object" is checked here.
 */
const plainObject = <T>() =>
  z.custom<T>((v) => typeof v === 'object' && v !== null && !Array.isArray(v), {
    message: 'expected an object',
  });

const rulesInput = plainObject<MatchRules>();
const eloParamsInput = plainObject<EloParams>();

/** A new league; the acting player becomes its owner. Defaults: ITTF 11-point best of five, default Elo. */
export const CreateLeagueInput = z.strictObject({
  name,
  defaultRules: rulesInput.optional(),
  eloParams: eloParamsInput.optional(),
});
export type CreateLeagueInput = z.infer<typeof CreateLeagueInput>;

/** Changes the given settings of a league; at least one must be given. */
export const UpdateLeagueSettingsInput = z
  .strictObject({
    leagueId: z.string().min(1),
    name: name.optional(),
    defaultRules: rulesInput.optional(),
    eloParams: eloParamsInput.optional(),
  })
  .refine(
    (i) => i.name !== undefined || i.defaultRules !== undefined || i.eloParams !== undefined,
    {
      message: 'give at least one of name, defaultRules, eloParams',
    },
  );
export type UpdateLeagueSettingsInput = z.infer<typeof UpdateLeagueSettingsInput>;

/** Adds or removes `playerId` in `leagueId`. */
export const MemberInput = z.strictObject({
  leagueId: z.string().min(1),
  playerId: z.string().min(1),
});
export type MemberInput = z.infer<typeof MemberInput>;

export const MemberRole = z.enum(['owner', 'organizer', 'player']);
export type MemberRole = z.infer<typeof MemberRole>;

/** `myRole`: the acting player's role in the league, or `null` when they have no active membership. */
export const LeagueView = z
  .strictObject({
    id: z.string(),
    name,
    defaultRules: MatchRules,
    eloParams: EloParams,
    myRole: MemberRole.nullable(),
  })
  .readonly();
export type LeagueView = z.infer<typeof LeagueView>;

/** `active` is false for a removed member (their matches stay, LG-4). */
export const MemberView = z
  .strictObject({ player: PlayerView, role: MemberRole, active: z.boolean() })
  .readonly();
export type MemberView = z.infer<typeof MemberView>;
