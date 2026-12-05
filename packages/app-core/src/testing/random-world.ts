import type { MemberView } from '@edgepong/contracts';
import type { RandomSource, Result } from '@edgepong/domain';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { Ctx } from '../shared/ctx.js';
import { must, newLeague, newPlayer, setUpMe, type Harness } from './journey-harness.js';
import { eventIdOf } from './match-fixtures.js';
import { randomLiveScript } from './random-outcomes.js';

/** A core with a profile, two leagues and four players in both, plus the random source of one seed. */
export interface World {
  readonly h: Harness;
  readonly ctx: Ctx;
  readonly random: RandomSource;
  readonly leagues: readonly string[];
  /** The next scorer event id number (`eventIdOf`). */
  nextEvent: number;
  nextPlayer: number;
  nextTournament: number;
}

export async function setUpWorld(h: Harness, random: RandomSource): Promise<World> {
  const ctx = await setUpMe(h);
  const players = [];
  for (const name of ['Bob', 'Cid', 'Dan', 'Eve']) players.push(await newPlayer(h, ctx, name));
  const leagues = [
    await newLeague(h, ctx, 'Office', players),
    await newLeague(h, ctx, 'Training', players),
  ];
  return { h, ctx, random, leagues, nextEvent: 1, nextPlayer: 1, nextTournament: 1 };
}

/** A command's outcome as the suite records it: `ok` or the error code. */
export const outcomeOf = (r: Result<unknown, AppCoreError>): string => (r.ok ? 'ok' : r.error.code);

export const confirmation = { confirmed: true } as const;

export const members = async (w: World, leagueId: string): Promise<readonly MemberView[]> =>
  must(await w.h.core.leagues.members(w.ctx, { leagueId }), 'leagues.members');

/** The ids of the league's active members. */
export const activeMembers = async (w: World, leagueId: string): Promise<readonly string[]> =>
  (await members(w, leagueId)).filter((m) => m.active).map((m) => m.player.id);

/** Scores a live match with a random Bo1 script through `matches.appendEvents`: to its end, or only its body. */
export async function playScript(w: World, matchId: string, toTheEnd: boolean): Promise<string> {
  const script = randomLiveScript(w.random);
  const batch = (events: typeof script.body) =>
    events.map((event) => ({ eventId: eventIdOf(w.nextEvent++), event }));
  const body = await w.h.core.matches.appendEvents(w.ctx, { matchId, events: batch(script.body) });
  if (!body.ok || !toTheEnd) return outcomeOf(body);
  const end = { matchId, events: batch(script.end), confirmation };
  return outcomeOf(await w.h.core.matches.appendEvents(w.ctx, end));
}

/** Plays a just-started live match a random amount: not at all, its body only, or to its end. */
export async function playSome(w: World, matchId: string): Promise<string> {
  const plays = w.random.nextInt(3);
  return plays === 0 ? 'ok' : playScript(w, matchId, plays === 2);
}
