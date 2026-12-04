import { RenamePlayerInput, type PlayerView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { playerReader, toPlayerView } from '../player-reader.js';

/** `players.rename`: changes the given fields of a player (display name, color, initials). */
export const renamePlayer = defineCommand<RenamePlayerInput, PlayerView>(
  'players.rename',
  RenamePlayerInput,
  async (deps, _ctx, input) => {
    const { current, meId } = await deps.store.read(async (tx) => ({
      current: await playerReader.get(tx, input.playerId),
      meId: await playerReader.meId(tx),
    }));
    if (current === undefined) {
      return err(appError('PLAYER_NOT_FOUND', { playerId: input.playerId }));
    }
    const { version, ...fields } = current;
    const updated = {
      ...fields,
      displayName: input.displayName ?? current.displayName,
      color: input.color ?? current.color,
      initials: input.initials ?? current.initials,
      updatedAt: deps.clock.now(),
    };
    return ok({
      changes: ChangeSet.empty.put('player', updated, version),
      value: toPlayerView(updated, meId),
      events: [],
    });
  },
);
