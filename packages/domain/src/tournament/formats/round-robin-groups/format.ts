import { domainError } from '../../../shared/domain-error.js';
import { seededRandom, type RandomSource } from '../../../shared/random.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type {
  Fixture,
  FixtureResult,
  SeededEntry,
  Standing,
  TournamentError,
  TournamentFormat,
} from '../../format.js';
import type { EntryId, FixtureId, StageId } from '../../ids.js';
import { bergerRounds } from './berger.js';
import { validateRoundRobinConfig, type RoundRobinConfig } from './config.js';
import { snakeGroups } from './snake.js';
import { rankGroup, type GroupMatch } from './standings.js';
import { tallyOutcome } from './tally.js';

export interface RoundRobinGroup {
  id: string;
  /** Entries in group-position order (seed order inside the group). */
  entries: EntryId[];
  /** Drawn at initialize; the group's tie lots use `seededRandom(String(lotSeed))`. */
  lotSeed: number;
}

export interface RoundRobinState {
  stageId: StageId;
  config: RoundRobinConfig;
  groups: RoundRobinGroup[];
  fixtures: Fixture[];
}

function buildFixtures(stageId: StageId, group: RoundRobinGroup, g: number, q: number): Fixture[] {
  const size = group.entries.length;
  const rounds = bergerRounds(size, q + 1 <= size ? [q, q + 1] : null);
  return rounds.flatMap((pairs, r) =>
    pairs.map(([a, b], m): Fixture => ({
      id: `${stageId}-g${g + 1}-r${r + 1}-m${m + 1}` as FixtureId,
      stageId,
      round: r + 1,
      groupId: group.id,
      a: group.entries[a - 1] as EntryId,
      b: group.entries[b - 1] as EntryId,
      status: 'ready',
    })),
  );
}

function initialize(
  stageId: StageId,
  entries: readonly SeededEntry[],
  config: RoundRobinConfig,
  random: RandomSource,
): Result<RoundRobinState, TournamentError> {
  const ids = new Set(entries.map((e) => e.entryId));
  if (ids.size !== entries.length)
    return err(domainError('ENTRIES_INVALID', { reason: 'duplicate' }));
  const groupCount = config.groupCount ?? Math.ceil(entries.length / (config.groupSize ?? 1));
  if (entries.length < 2 * groupCount) {
    return err(domainError('ENTRIES_INVALID', { entries: entries.length, groupCount }));
  }
  const smallest = Math.floor(entries.length / groupCount);
  if (config.qualifiersPerGroup >= smallest) {
    return err(
      domainError('CONFIG_INVALID', { field: 'qualifiersPerGroup', smallestGroup: smallest }),
    );
  }
  // One lot seed per group, in group order; snake and Berger use no randomness.
  const groups = snakeGroups(entries, groupCount).map((members, i): RoundRobinGroup => ({
    id: `g${i + 1}`,
    entries: members.map((e) => e.entryId),
    lotSeed: random.nextInt(2 ** 31),
  }));
  const fixtures = groups.flatMap((group, g) =>
    buildFixtures(stageId, group, g, config.qualifiersPerGroup),
  );
  return ok({ stageId, config: { ...config }, groups, fixtures });
}

function applyResult(
  state: RoundRobinState,
  result: FixtureResult,
): Result<RoundRobinState, TournamentError> {
  const fixture = state.fixtures.find((f) => f.id === result.fixtureId);
  if (fixture === undefined)
    return err(domainError('UNKNOWN_FIXTURE', { fixtureId: result.fixtureId }));
  if (fixture.outcome !== undefined) {
    return err(domainError('DUPLICATE_RESULT', { fixtureId: result.fixtureId }));
  }
  const fixtures = state.fixtures.map((f): Fixture =>
    f.id === fixture.id ? { ...f, status: 'done', outcome: result.outcome } : f,
  );
  return ok({ ...state, fixtures });
}

function groupMatches(state: RoundRobinState, groupId: string): GroupMatch[] {
  return state.fixtures.flatMap((f) =>
    f.groupId === groupId && f.outcome !== undefined && f.a !== null && f.b !== null
      ? [{ a: f.a, b: f.b, t: tallyOutcome(f.outcome, state.config.gamesToWin) }]
      : [],
  );
}

/** Per group, ITTF order from the results so far (TR-5, TR-9); groups in group order. */
function standings(state: RoundRobinState): readonly Standing[] {
  return state.groups.flatMap((group) =>
    rankGroup(
      group.entries,
      groupMatches(state, group.id),
      seededRandom(String(group.lotSeed)),
    ).map((s): Standing => ({ ...s, groupId: group.id })),
  );
}

export const roundRobinGroups: TournamentFormat<RoundRobinConfig, RoundRobinState> = {
  id: 'round-robin-groups',
  validateConfig: validateRoundRobinConfig,
  initialize,
  fixtures: (state) => state.fixtures,
  pendingFixtures: (state) => state.fixtures.filter((f) => f.status === 'ready'),
  applyResult,
  standings,
  isComplete: (state) => state.fixtures.every((f) => f.status === 'done'),
};
