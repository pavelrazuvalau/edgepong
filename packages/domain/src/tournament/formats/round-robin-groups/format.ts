import { domainError } from '../../../shared/domain-error.js';
import type { RandomSource } from '../../../shared/random.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type {
  Fixture,
  FixtureResult,
  InitializeError,
  SeededEntry,
  Slot,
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
import { outcomeError } from '../../stage-rules.js';

export interface RoundRobinGroup {
  readonly id: string;
  /** Entries in group-position order (seed order inside the group). */
  readonly entries: readonly EntryId[];
  /** Drawn at initialize; seeds the group's tie lots, one stream per tie (`rankGroup`). */
  readonly lotSeed: number;
}

export interface RoundRobinState {
  readonly stageId: StageId;
  readonly config: RoundRobinConfig;
  readonly groups: readonly RoundRobinGroup[];
  readonly fixtures: readonly Fixture[];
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
): Result<RoundRobinState, InitializeError> {
  const ids = new Set(entries.map((e) => e.entryId));
  if (ids.size !== entries.length)
    return err(domainError('ENTRIES_INVALID', { reason: 'duplicate-entry' } as const));
  const groupCount = config.groupCount ?? Math.ceil(entries.length / (config.groupSize ?? 1));
  // Every group needs 2 entries; no entries (or no group) would give an empty, "complete" stage.
  if (groupCount < 1 || entries.length < 2 * groupCount) {
    return err(
      domainError('ENTRIES_INVALID', {
        reason: 'too-few',
        entries: entries.length,
        groupCount,
      } as const),
    );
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
  const invalid = outcomeError(state.config.rules, fixture.id, result.outcome);
  if (invalid !== null) return err(invalid);
  const fixtures = state.fixtures.map((f): Fixture =>
    f.id === fixture.id ? { ...f, status: 'done', outcome: result.outcome } : f,
  );
  return ok({ ...state, fixtures });
}

function groupMatches(state: RoundRobinState, groupId: string): GroupMatch[] {
  return state.fixtures.flatMap((f) =>
    f.groupId === groupId && f.outcome !== undefined && f.a !== null && f.b !== null
      ? [{ a: f.a, b: f.b, t: tallyOutcome(f.outcome, state.config.rules) }]
      : [],
  );
}

const groupComplete = (state: RoundRobinState, groupId: string): boolean =>
  state.fixtures.every((f) => f.groupId !== groupId || f.status === 'done');

/**
 * Per group, ITTF order from the results so far (TR-5, TR-9); groups in group order. A row placed
 * by lot is `provisional` until every fixture of its group has a result.
 */
function standings(state: RoundRobinState): readonly Standing[] {
  return state.groups.flatMap((group) => {
    const complete = groupComplete(state, group.id);
    const rows = rankGroup(group.entries, groupMatches(state, group.id), group.lotSeed);
    return rows.map((s): Standing => ({
      ...s,
      groupId: group.id,
      provisional: s.decidedBy === 'lot' && !complete,
    }));
  });
}

const slotId = (stageId: StageId, groupId: string, position: number): EntryId =>
  `slot:${stageId}:${groupId}:${position}` as EntryId;

/**
 * Qualifier slots, position-major: every group's 1st in group order, then every 2nd, … up to
 * `count` (a position a smaller group lacks is skipped). Seed = order + 1 (group 1 holds seed 1
 * by snake seeding); `separationKey` = group, so the knockout keeps a group's slots apart;
 * `source` = `{ stageId, groupId, position }`.
 */
function slots(state: RoundRobinState, count: number): readonly Slot[] {
  const out: Slot[] = [];
  for (let position = 1; position <= count; position += 1) {
    for (const group of state.groups) {
      if (position > group.entries.length) continue;
      const id = slotId(state.stageId, group.id, position);
      const source = { stageId: state.stageId, groupId: group.id, position };
      out.push({ id, seed: out.length + 1, separationKey: group.id, source });
    }
  }
  return out;
}

/** The entry at the slot's group position (`slot.source`) once every match of that group has a result. */
function resolve(state: RoundRobinState, slot: Slot): EntryId | null {
  const { stageId, groupId, position } = slot.source;
  const group = state.groups.find((g) => g.id === groupId);
  if (stageId !== state.stageId || group === undefined) return null;
  if (!groupComplete(state, group.id)) return null;
  const ranked = rankGroup(group.entries, groupMatches(state, group.id), group.lotSeed);
  return ranked[position - 1]?.entryId ?? null;
}

export const roundRobinGroups: TournamentFormat<RoundRobinConfig, RoundRobinState> = {
  id: 'round-robin-groups',
  validateConfig: validateRoundRobinConfig,
  matchRules: (config) => config.rules,
  initialize,
  fixtures: (state) => state.fixtures,
  pendingFixtures: (state) => state.fixtures.filter((f) => f.status === 'ready'),
  applyResult,
  standings,
  isComplete: (state) => state.fixtures.every((f) => f.status === 'done'),
  advancement: {
    accepts: (config, count) => count === config.qualifiersPerGroup,
    slots,
    resolve,
  },
};
