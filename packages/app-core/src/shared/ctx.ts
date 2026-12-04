import type { PlayerId } from '@edgepong/domain';

/**
 * On whose behalf a use case runs: the acting player, never an account (spec 4a §4). Local mode reads it from
 * the `localProfile` record; the server resolves session → account → bound player.
 */
export interface Ctx {
  readonly actor: PlayerId;
}
