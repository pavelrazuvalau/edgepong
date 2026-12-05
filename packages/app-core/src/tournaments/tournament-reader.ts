import { tournamentMatchPort, type MatchRecord } from '../matches/index.js';
import type { TournamentId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';
import type { TournamentEntryRecord } from './tournament-entry.record.js';
import type { TournamentRecord } from './tournament.record.js';

/**
 * What the read path needs of one tournament (spec 4b §4.2), read in one snapshot: the record, its entries (by
 * id: entry order), its kept linked matches (`tournamentMatchPort.linked`) and its match watermark
 * (`tournamentHistory.version`, 0 before its first linked match).
 */
export interface TournamentRead {
  readonly tournament: TournamentRecord;
  readonly entries: readonly TournamentEntryRecord[];
  readonly matches: readonly MatchRecord[];
  readonly history: number;
}

/** Reads the tournament `id` with everything its view and projection need, or undefined when it does not exist. */
export async function readTournament(tx: ReadTx, id: string): Promise<TournamentRead | undefined> {
  const tournament = await tx.get('tournament', id);
  return tournament === undefined ? undefined : readAround(tx, tournament);
}

/** Reads what the view and projection of `tournament`, already read, need besides the record. */
export async function readAround(
  tx: ReadTx,
  tournament: TournamentRecord,
): Promise<TournamentRead> {
  const tournamentId: TournamentId = tournament.id;
  return {
    tournament,
    entries: await tx.byIndex('tournamentEntry', 'byTournament', tournamentId),
    matches: await tournamentMatchPort.linked(tx, tournamentId),
    history: (await tx.get('tournamentHistory', tournamentId))?.version ?? 0,
  };
}

/** The tournaments of a league, by id (creation order). */
export const tournamentsOfLeague = (
  tx: ReadTx,
  leagueId: string,
): Promise<readonly TournamentRecord[]> => tx.byIndex('tournament', 'byLeague', leagueId);

/** The tournament version of views and caches (spec 4b §4.2): `"<tournament.version>.<history>"`. */
export const versionOf = (read: Pick<TournamentRead, 'tournament' | 'history'>): string =>
  `${read.tournament.version}.${read.history}`;
