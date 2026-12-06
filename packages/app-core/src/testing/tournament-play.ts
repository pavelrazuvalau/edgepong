import type { FixtureView, MatchOutcome, SideView, TournamentView } from '@edgepong/contracts';
import { getTournament } from '../tournaments/queries/get-tournament.query.js';
import { recordFixtureResult } from '../tournaments/commands/record-fixture-result.command.js';
import { startFixtureMatch } from '../tournaments/commands/start-fixture-match.command.js';
import { draftWith, drawDirectly, leagueWith } from './tournament-fixtures.js';

/** A league with a drawn tournament (spec files only). */
export type PlaySetup = Awaited<ReturnType<typeof leagueWith>>;

/** A drawn tournament of `players` (seeds in that order) on `plan`, in a league of exactly them. */
export async function drawnTournament(plan: object, players: readonly string[]) {
  const s = await leagueWith(players.length);
  const tournamentId = await draftWith(s, players, plan);
  await drawDirectly(s.deps, tournamentId, players);
  return { s, tournamentId };
}

/** `tournaments.get`; throws on an error (setup and assertions only). */
export async function viewOf(s: PlaySetup, tournamentId: string): Promise<TournamentView> {
  const r = await getTournament(s.deps)(s.ctx, { tournamentId });
  if (!r.ok) throw new Error(`viewOf: ${r.error.code}`);
  return r.value;
}

/** The fixture `id` of a view; throws when the view has none. */
export function fixtureOf(v: TournamentView, id: string): FixtureView {
  const f = v.stages.flatMap((st) => st.fixtures).find((x) => x.id === id);
  if (f === undefined) throw new Error(`fixtureOf: no fixture ${id}`);
  return f;
}

/** The player of a side; throws for a slot. */
export function playerOf(side: SideView): string {
  if (side.kind !== 'player') throw new Error(`playerOf: the side is a ${side.kind}`);
  return side.playerId;
}

/** `tournaments.recordResult`, confirmed; returns the match id and throws when it fails (setup only). */
export async function recordOk(
  s: PlaySetup,
  tournamentId: string,
  fixtureId: string,
  outcome: MatchOutcome,
): Promise<string> {
  const r = await recordFixtureResult(s.deps)(s.ctx, {
    tournamentId,
    fixtureId,
    outcome,
    confirmation: { confirmed: true },
  });
  if (!r.ok) throw new Error(`recordOk ${fixtureId}: ${r.error.code}`);
  return r.value.value.id;
}

/** `tournaments.startMatch`; returns the match id and throws when it fails (setup only). */
export async function startOk(
  s: PlaySetup,
  tournamentId: string,
  fixtureId: string,
): Promise<string> {
  const r = await startFixtureMatch(s.deps)(s.ctx, {
    tournamentId,
    fixtureId,
    firstServer: 'A',
    leftSide: 'A',
  });
  if (!r.ok) throw new Error(`startOk ${fixtureId}: ${r.error.code}`);
  return r.value.value.id;
}

/** The `tournamentHistory` version (0 before the first linked match). */
export const tournamentHistoryOf = (s: PlaySetup, tournamentId: string): Promise<number> =>
  s.deps.store.read(async (tx) => (await tx.get('tournamentHistory', tournamentId))?.version ?? 0);

/** The `leagueHistory` version of the setup's league (0 before the first counting match). */
export const leagueHistoryOf = (s: PlaySetup): Promise<number> =>
  s.deps.store.read(async (tx) => (await tx.get('leagueHistory', s.leagueId))?.version ?? 0);

/** A Bo1 game won by A or B 11–`loser`. */
export const won = (winner: 'A' | 'B', loser = 5): MatchOutcome => ({
  kind: 'played',
  winner,
  games: [winner === 'A' ? [11, loser] : [loser, 11]],
});
