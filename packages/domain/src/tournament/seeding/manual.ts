import { domainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type { SeededEntry, TournamentError } from '../format.js';
import type { EntryId } from '../ids.js';

/**
 * Seeds 1..n in the given order; `ENTRIES_INVALID { reason: 'order-repeats', entryId }` for an id listed twice. The order
 * is the organizer's decision, so here the input order is the result by design.
 */
export function seedManual(
  order: readonly EntryId[],
): Result<readonly SeededEntry[], TournamentError> {
  const seen = new Set<EntryId>();
  for (const entryId of order) {
    if (seen.has(entryId))
      return err(domainError('ENTRIES_INVALID', { reason: 'order-repeats', entryId } as const));
    seen.add(entryId);
  }
  return ok(order.map((entryId, i) => ({ entryId, seed: i + 1 })));
}
