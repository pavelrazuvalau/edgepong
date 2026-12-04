import type { LeagueView, MemberRole } from '@edgepong/contracts';
import type { RecordDraft } from '../shared/change-set.js';
import type { ReadTx } from '../shared/store.js';
import type { LeagueRecord } from './league.record.js';

/** Reads of the leagues context over a `ReadTx`. */
export interface LeagueReader {
  get(tx: ReadTx, id: string): Promise<LeagueRecord | undefined>;
  /** Every league, ordered by id (creation order). */
  list(tx: ReadTx): Promise<readonly LeagueRecord[]>;
}

export const leagueReader: LeagueReader = {
  get: (tx, id) => tx.get('league', id),
  list: (tx) => tx.all('league'),
};

export const toLeagueView = (l: RecordDraft<'league'>, myRole: MemberRole | null): LeagueView => ({
  id: l.id,
  name: l.name,
  defaultRules: l.defaultRules,
  eloParams: l.rating.params,
  myRole,
});
