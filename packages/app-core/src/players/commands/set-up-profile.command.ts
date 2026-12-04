import { SetUpProfileInput, type PlayerView } from '@edgepong/contracts';
import { err, ok, type PlayerId } from '@edgepong/domain';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import { defineCommand } from '../../shared/use-case.js';
import { LOCAL_PROFILE_ID } from '../local-profile.record.js';
import { newPlayer } from '../new-player.js';
import { playerReader, toPlayerView } from '../player-reader.js';

export interface Profile {
  readonly actor: PlayerId;
  readonly player: PlayerView;
}

/**
 * `profile.setUp` (LM-1): first start; creates "me" and the `localProfile` in one change set. Like every use case
 * it takes a `Ctx`, although no actor exists yet: the caller passes any placeholder actor, which is not read
 * (the new player's id is returned as `actor` for every later call).
 */
export const setUpProfile = defineCommand<SetUpProfileInput, Profile>(
  'profile.setUp',
  SetUpProfileInput,
  async (deps, _ctx, input) => {
    const existing = await deps.store.read((tx) => playerReader.meId(tx));
    if (existing !== null) return err(appError('PROFILE_EXISTS', { playerId: existing }));
    const player = newPlayer(deps, input);
    const changes = ChangeSet.empty.put('player', player, null).put(
      'localProfile',
      {
        id: LOCAL_PROFILE_ID,
        playerId: player.id,
        createdAt: player.createdAt,
        updatedAt: player.updatedAt,
      },
      null,
    );
    const view = toPlayerView(player, player.id);
    return ok({ changes, value: { actor: player.id, player: view }, events: [] });
  },
);
