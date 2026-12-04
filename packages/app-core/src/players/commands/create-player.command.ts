import { CreatePlayerInput, type PlayerView } from '@edgepong/contracts';
import { ok } from '@edgepong/domain';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { newPlayer } from '../new-player.js';
import { toPlayerView } from '../player-reader.js';

/** `players.create` (LG-9): a new player on this device; never "me" (see `setUpProfile`). */
export const createPlayer = defineCommand<CreatePlayerInput, PlayerView>(
  'players.create',
  CreatePlayerInput,
  (deps, _ctx, input) => {
    const player = newPlayer(deps, input);
    return Promise.resolve(
      ok({
        changes: ChangeSet.empty.put('player', player, null),
        value: toPlayerView(player, null),
        events: [],
      }),
    );
  },
);
