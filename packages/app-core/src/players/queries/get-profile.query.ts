import { ok } from '@edgepong/domain';
import { z } from 'zod';
import { StorageError } from '../../shared/storage-error.js';
import { defineQuery } from '../../shared/use-case.js';
import { playerReader, toPlayerView } from '../player-reader.js';
import type { Profile } from '../commands/set-up-profile.command.js';

/** `profile.get` (LM-1): the actor of this device with its view, or `null` before the first start. */
export const getProfile = defineQuery<unknown, Profile | null>(
  'profile.get',
  z.unknown(),
  async (deps) =>
    ok(
      await deps.store.read(async (tx): Promise<Profile | null> => {
        const meId = await playerReader.meId(tx);
        if (meId === null) return null;
        const player = await playerReader.get(tx, meId);
        // The profile names a player that is gone: the data is corrupt, not an expected failure.
        if (player === undefined) throw new StorageError('STORAGE_CORRUPTED', { kind: 'player' });
        return { actor: meId, player: toPlayerView(player, meId) };
      }),
    ),
);
