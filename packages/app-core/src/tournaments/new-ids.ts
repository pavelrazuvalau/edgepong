import type { CoreDeps } from '../shared/deps.js';
import { parseTournamentId, type TournamentId } from '../shared/ids.js';

type IdDeps = Pick<CoreDeps, 'ids'>;

const fresh = (deps: IdDeps): string => {
  const id = deps.ids.next();
  if (parseTournamentId(id) === null) {
    throw new TypeError('IdGenerator returned an id that is not a UUID v7');
  }
  return id;
};

export const newTournamentId = (deps: IdDeps): TournamentId => fresh(deps) as TournamentId;

/** A `TournamentEntry` id: a plain UUID v7 (the entry is found by `[tournamentId, playerId]`). */
export const newEntryId = (deps: IdDeps): string => fresh(deps);
