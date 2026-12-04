import { domainError, type DomainError } from './domain-error.js';
import { err, ok, type Result } from './result.js';

export interface Registry<T extends { readonly id: string }> {
  get(id: string): Result<T, DomainError<'UNKNOWN_STRATEGY'>>;
  ids(): readonly string[];
}

export function createRegistry<T extends { readonly id: string }>(
  items: readonly T[],
): Registry<T> {
  const byId = new Map<string, T>();
  for (const item of items) {
    if (byId.has(item.id)) throw new Error(`Duplicate registry id: ${item.id}`);
    byId.set(item.id, item);
  }
  return {
    get(id) {
      const item = byId.get(id);
      return item === undefined ? err(domainError('UNKNOWN_STRATEGY', { id })) : ok(item);
    },
    ids: () => [...byId.keys()],
  };
}
