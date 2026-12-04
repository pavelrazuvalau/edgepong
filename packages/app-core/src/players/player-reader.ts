import type { PlayerView } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import type { RecordDraft } from '../shared/change-set.js';
import type { ReadTx } from '../shared/store.js';
import { LOCAL_PROFILE_ID } from './local-profile.record.js';
import type { PlayerRecord } from './player.record.js';

/** Reads of the players context over a `ReadTx`; other contexts reach players only through this. */
export interface PlayerReader {
  get(tx: ReadTx, id: string): Promise<PlayerRecord | undefined>;
  /** Every player, ordered by id. */
  list(tx: ReadTx): Promise<readonly PlayerRecord[]>;
  /** The player of the local profile ("me"), or null when the profile is not set up. */
  meId(tx: ReadTx): Promise<PlayerId | null>;
}

export const playerReader: PlayerReader = {
  get: (tx, id) => tx.get('player', id),
  list: (tx) => tx.all('player'),
  meId: async (tx) => (await tx.get('localProfile', LOCAL_PROFILE_ID))?.playerId ?? null,
};

export const toPlayerView = (p: RecordDraft<'player'>, meId: PlayerId | null): PlayerView => ({
  id: p.id,
  displayName: p.displayName,
  color: p.color,
  initials: p.initials,
  isMe: p.id === meId,
});
