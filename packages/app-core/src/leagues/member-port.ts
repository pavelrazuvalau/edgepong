import type { ReadTx } from '../shared/store.js';
import type { MembershipRecord } from './membership.record.js';
import { membershipReader } from './membership-reader.js';

/** What `matches` asks of `leagues`: who is currently a member (spec 4a §3). */
export interface MemberPort {
  /** The membership of `playerId` in `leagueId` when it is active (not removed), else undefined. */
  activeMember(
    tx: ReadTx,
    leagueId: string,
    playerId: string,
  ): Promise<MembershipRecord | undefined>;
}

export const memberPort: MemberPort = {
  activeMember: async (tx, leagueId, playerId) => {
    const m = await membershipReader.find(tx, leagueId, playerId);
    return m !== undefined && m.removedAt === null ? m : undefined;
  },
};
