import { z } from 'zod';
import { MatchRules } from '../matches/match-rules.js';
import { plainObject } from './plain-object.js';
import { PlayerView } from './players.js';

const id = z.string().min(1);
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
    leagueId: id,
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
export const MemberInput = z.strictObject({ leagueId: id, playerId: id });
export type MemberInput = z.infer<typeof MemberInput>;

/** Lists every membership of `leagueId`, removed members included. */
export const ListMembersInput = z.strictObject({ leagueId: id });
export type ListMembersInput = z.infer<typeof ListMembersInput>;

export const MemberRole = z.enum(['owner', 'organizer', 'player']);
export type MemberRole = z.infer<typeof MemberRole>;

/** `myRole`: the acting player's role in the league, or `null` when they have no active membership. */
export const LeagueView = z
  .strictObject({
    id,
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
