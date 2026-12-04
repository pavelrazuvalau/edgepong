import { playerReader } from '../players/index.js';
import { StorageError } from '../shared/storage-error.js';
import type { ReadTx } from '../shared/store.js';

/**
 * The player records of a match's two sides (for the MT-7 rule). A missing one is a dangling level-0
 * reference: corrupt data, `STORAGE_CORRUPTED` (spec 4a §5.4).
 */
export async function matchPlayers(tx: ReadTx, sides: { readonly a: string; readonly b: string }) {
  return [await playerOf(tx, sides.a), await playerOf(tx, sides.b)] as const;
}

async function playerOf(tx: ReadTx, id: string) {
  const player = await playerReader.get(tx, id);
  if (player === undefined) {
    throw new StorageError('STORAGE_CORRUPTED', {
      kind: 'player',
      id,
      reason: 'dangling-reference',
    });
  }
  return player;
}
