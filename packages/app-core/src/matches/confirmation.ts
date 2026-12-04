import type { MatchOutcome } from '@edgepong/contracts';
import { err, ok, type PlayerId, type Result } from '@edgepong/domain';
import { appError, type AppCoreError } from '../shared/app-core-error.js';

/** MT-7: who confirmed a result, and when; stored on the match. */
export interface Confirmation {
  readonly by: PlayerId;
  readonly at: number;
}

/**
 * The confirmation to store with a result (spec 4a §7, MT-7). Required when either player has no account
 * (in 4a every player, since `PlayerRecord.accountId` is always null), so the server reuses the rule unchanged. A match without an outcome (abandoned with
 * reason `other`) has no result to confirm: `null`. `stamp` is the acting player and the current time.
 */
export function requireConfirmation(
  match: { readonly outcome: MatchOutcome | null },
  players: readonly { readonly accountId: string | null }[],
  input: { readonly confirmation?: { readonly confirmed: true } | undefined },
  stamp: Confirmation,
): Result<Confirmation | null, AppCoreError> {
  if (match.outcome === null) return ok(null);
  if (input.confirmation !== undefined) return ok(stamp);
  const required = players.some((p) => p.accountId === null);
  return required ? err(appError('CONFIRMATION_REQUIRED')) : ok(null);
}
