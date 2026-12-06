import type { MatchView, ScoreEvent } from '@edgepong/contracts';
import { foldMatch, type InProgressState } from '@edgepong/domain/scoring';
import type { RecordDraft } from '../shared/change-set.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import type { MatchEventRecord } from './match-event.record.js';
import type { MatchRecord } from './match.record.js';
import { shownRated } from './ratability.js';

/** Reads of the matches context over a `ReadTx`. */
export interface MatchReader {
  get(tx: ReadTx, id: string): Promise<MatchRecord | undefined>;
  /** The event log of a match, ordered by `seq`. */
  events(tx: ReadTx, matchId: string): Promise<readonly MatchEventRecord[]>;
}

export const matchReader: MatchReader = {
  get: (tx, id) => tx.get('match', id),
  events: (tx, matchId) => tx.byIndex('matchEvent', 'byMatch', matchId),
};

/**
 * The state of a live match: the fold of its stored log (level 0), which must be in progress. A stored log
 * that does not fold to that is corrupt data, not an expected failure.
 */
export function liveState(
  match: { readonly id: string; readonly rules: MatchRecord['rules'] },
  events: readonly ScoreEvent[],
): InProgressState {
  const folded = foldMatch(match.rules, events);
  if (folded.ok && folded.value.status === 'in-progress') return folded.value;
  const reason = folded.ok ? 'live-log-ended' : folded.error.code;
  throw new StorageError('STORAGE_CORRUPTED', { kind: 'matchEvent', id: match.id, reason });
}

/** A match as shown; `state` only while it is live. */
export function toMatchView(m: RecordDraft<'match'>, state?: InProgressState): MatchView {
  const view: MatchView = {
    id: m.id,
    leagueId: m.leagueId,
    a: m.a,
    b: m.b,
    rules: m.rules,
    rated: shownRated(m),
    mode: m.mode,
    status: m.status,
    outcome: m.outcome,
    playedAt: m.playedAt,
    endedAt: m.endedAt,
    confirmation: m.confirmation,
    tournament: m.tournament,
  };
  return state === undefined ? view : { ...view, state };
}

/** A match as shown, read in `tx`: a live match carries the fold of its stored log. */
export async function readView(tx: ReadTx, m: RecordDraft<'match'>): Promise<MatchView> {
  if (m.status !== 'live') return toMatchView(m);
  const events = await matchReader.events(tx, m.id);
  return toMatchView(
    m,
    liveState(
      m,
      events.map((e) => e.event),
    ),
  );
}
