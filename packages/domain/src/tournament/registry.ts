import { createRegistry, type Registry } from '../shared/registry.js';
import type { AnyTournamentFormat } from './format.js';

export function createFormatRegistry(
  formats: readonly AnyTournamentFormat[],
): Registry<AnyTournamentFormat> {
  return createRegistry(formats);
}
