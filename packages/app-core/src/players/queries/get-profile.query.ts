import { ok } from '@edgepong/domain';
import { z } from 'zod';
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
        // A profile that names a player who is gone is corrupt data (STORAGE_CORRUPTED), not an expected failure.
        const player = await playerReader.referenced(tx, meId);
        return { actor: meId, player: toPlayerView(player, meId) };
      }),
    ),
);
