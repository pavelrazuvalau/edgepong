import { createRegistry, type Registry } from '../shared/registry.js';
import type { AnyTournamentFormat } from './format.js';
import { roundRobinGroups } from './formats/round-robin-groups/format.js';
import { singleElimination } from './formats/single-elimination/format.js';

export function createFormatRegistry(
  formats: readonly AnyTournamentFormat[],
): Registry<AnyTournamentFormat> {
  return createRegistry(formats);
}

/**
 * The built-in formats, by id (03 §6); the pipeline resolves `StagePlan.formatId` here. No cast is
 * needed to erase Config/State: the contract's members are method signatures, whose parameters
 * TypeScript checks bivariantly, so a concrete format is assignable to `AnyTournamentFormat`.
 */
export const tournamentFormats: Registry<AnyTournamentFormat> = createFormatRegistry([
  roundRobinGroups,
  singleElimination,
]);
