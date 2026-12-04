import type { PlayerView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { z } from 'zod';
import { defineQuery } from '../../shared/use-case.js';
import { playerReader, toPlayerView } from '../player-reader.js';

/** `players.list`: every player on the device; `isMe` marks the local profile's player. */
export const listPlayers = defineQuery<unknown, readonly PlayerView[]>(
  'players.list',
  z.unknown(),
  async (deps) =>
    ok(
      await deps.store.read(async (tx) => {
        const [players, meId] = await Promise.all([playerReader.list(tx), playerReader.meId(tx)]);
        return players.map((p) => toPlayerView(p, meId));
      }),
    ),
);
