import { domainError } from '../../shared/domain-error.js';
import { err, ok, type Result } from '../../shared/result.js';
import type { SeededEntry, TournamentError } from '../format.js';
import type { EntryId } from '../ids.js';

export function seedManual(order: readonly EntryId[]): Result<SeededEntry[], TournamentError> {
  const seen = new Set<EntryId>();
  for (const entryId of order) {
    if (seen.has(entryId)) return err(domainError('ENTRIES_INVALID', { entryId }));
    seen.add(entryId);
  }
  return ok(order.map((entryId, i) => ({ entryId, seed: i + 1 })));
}
