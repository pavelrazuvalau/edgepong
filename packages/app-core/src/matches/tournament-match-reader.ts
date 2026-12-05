import type { MatchOutcome } from '@edgepong/contracts';
import type { TournamentId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';
import type { MatchRecord } from './match.record.js';

/** How `tournaments` reads its matches: implemented by `matches`, the owner of the records. */
export interface TournamentMatchPort {
  /** The kept (not deleted) matches linked to the tournament, in any status, by fixture id, then match id. */
  linked(tx: ReadTx, tournamentId: TournamentId): Promise<readonly MatchRecord[]>;
}

export const tournamentMatchPort: TournamentMatchPort = {
  linked: async (tx, tournamentId) =>
    (await tx.byIndex('match', 'byTournament', tournamentId)).filter((m) => m.deletedAt === null),
};

type Ended = Pick<MatchRecord, 'status' | 'outcome'>;

/**
 * The result a linked match gives its fixture (spec 4b §4.1): a finished match's outcome, or an abandoned one's
 * when it ended with one (retired, walkover, disqualified); else none — abandoned without an outcome, voided
 * (whatever it kept) or live.
 */
export const fixtureResult = (m: Ended): MatchOutcome | null =>
  m.status === 'finished' || m.status === 'abandoned' ? m.outcome : null;

/**
 * Whether a linked match holds its fixture (spec 4b §4.1, §5.3 `started`): while live, or once it has a result.
 * A fixture whose matches are all voided, deleted or abandoned without an outcome is pending again.
 */
export const occupies = (m: Ended): boolean => m.status === 'live' || fixtureResult(m) !== null;
