import type { MemberRole, MemberView, PlayerView } from '@edgepong/contracts';
import type { RecordDraft } from '../shared/change-set.js';
import type { ReadTx } from '../shared/store.js';
import type { MembershipRecord } from './membership.record.js';

/** Reads of the memberships of a league over a `ReadTx`. */
export interface MembershipReader {
  /** The membership of `playerId` in `leagueId`, removed or not. */
  find(tx: ReadTx, leagueId: string, playerId: string): Promise<MembershipRecord | undefined>;
  /** Every membership of the league, removed ones included, ordered by id. */
  ofLeague(tx: ReadTx, leagueId: string): Promise<readonly MembershipRecord[]>;
  /** The role of `playerId` in `leagueId`, or null without an active membership. */
  activeRole(tx: ReadTx, leagueId: string, playerId: string): Promise<MemberRole | null>;
}

export const membershipReader: MembershipReader = {
  find: async (tx, leagueId, playerId) =>
    (await tx.byIndex('membership', 'byLeaguePlayer', [leagueId, playerId]))[0],
  ofLeague: (tx, leagueId) => tx.byIndex('membership', 'byLeague', leagueId),
  activeRole: async (tx, leagueId, playerId) => {
    const m = await membershipReader.find(tx, leagueId, playerId);
    return m === undefined || m.removedAt !== null ? null : m.role;
  },
};

export const toMemberView = (m: RecordDraft<'membership'>, player: PlayerView): MemberView => ({
  player,
  role: m.role,
  active: m.removedAt === null,
});
