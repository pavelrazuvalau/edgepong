import type { PlayerView } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import type { RecordDraft } from '../shared/change-set.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';
import { LOCAL_PROFILE_ID } from './local-profile.record.js';
import type { PlayerRecord } from './player.record.js';

/** Reads of the players context over a `ReadTx`; other contexts reach players only through this. */
export interface PlayerReader {
  get(tx: ReadTx, id: string): Promise<PlayerRecord | undefined>;
  /**
   * The player another level-0 record refers to (a membership, a match side). A missing one is a dangling
   * level-0 reference: corrupt data, thrown as `STORAGE_CORRUPTED { kind: 'player', id, reason:
   * 'dangling-reference' }` (spec 4a §5.4), never an expected failure.
   */
  referenced(tx: ReadTx, id: string): Promise<PlayerRecord>;
  /** Every player, ordered by id. */
  list(tx: ReadTx): Promise<readonly PlayerRecord[]>;
  /** The player of the local profile ("me"), or null when the profile is not set up. */
  meId(tx: ReadTx): Promise<PlayerId | null>;
}

export const playerReader: PlayerReader = {
  get: (tx, id) => tx.get('player', id),
  referenced: async (tx, id) => {
    const player = await tx.get('player', id);
    if (player === undefined) {
      throw new StorageError('STORAGE_CORRUPTED', {
        kind: 'player',
        id,
        reason: 'dangling-reference',
      });
    }
    return player;
  },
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
