import type { MatchOutcome } from '../../../scoring/index.js';
import { domainError } from '../../../shared/domain-error.js';
import type { RandomSource } from '../../../shared/random.js';
import { err, ok, type Result } from '../../../shared/result.js';
import type {
  DrawNotes,
  Fixture,
  FixtureResult,
  InitializeError,
  SeededEntry,
  TournamentError,
  TournamentFormat,
} from '../../format.js';
import type { EntryId, FixtureId, StageId } from '../../ids.js';
import { validateKnockoutConfig, type KnockoutConfig } from './config.js';
import { drawBracket } from './draw.js';
import { loserOf, winnerOf } from './sides.js';
import { knockoutStandings } from './standings.js';
import { outcomeError } from '../../stage-rules.js';

export interface KnockoutState {
  readonly stageId: StageId;
  readonly config: KnockoutConfig;
  /** First-round draw: position p at index p − 1, `null` = bye (`drawBracket`). */
  readonly draw: readonly (EntryId | null)[];
  /** Draw levels relaxed and why (`drawBracket`); empty `relaxed` when every level held. */
  readonly drawNotes: DrawNotes;
  /** Results by fixture id; fixtures are re-derived from the draw and these. */
  readonly outcomes: Readonly<Record<string, MatchOutcome>>;
  readonly fixtures: readonly Fixture[];
}

const matchId = (stageId: StageId, r: number, m: number): FixtureId =>
  `${stageId}-r${r}-m${m}` as FixtureId;
const thirdPlaceId = (stageId: StageId): FixtureId => `${stageId}-3rd` as FixtureId;

function fixture(
  base: Pick<Fixture, 'id' | 'stageId' | 'round' | 'a' | 'b'>,
  isFirstRound: boolean,
  outcomes: KnockoutState['outcomes'],
): Fixture {
  const outcome = outcomes[base.id];
  if (outcome !== undefined) return { ...base, status: 'done', outcome };
  if (isFirstRound && (base.a === null || base.b === null)) return { ...base, status: 'bye' };
  return { ...base, status: base.a !== null && base.b !== null ? 'ready' : 'waiting' };
}

function roundFixture(
  state: Omit<KnockoutState, 'fixtures'>,
  round: number,
  index: number,
  feeders: readonly Fixture[],
): Fixture {
  const { stageId, draw } = state;
  const [a, b] =
    round === 1
      ? [draw[2 * index] ?? null, draw[2 * index + 1] ?? null]
      : [winnerOf(feeders[2 * index] as Fixture), winnerOf(feeders[2 * index + 1] as Fixture)];
  const id = matchId(stageId, round, index + 1);
  return fixture({ id, stageId, round, a, b }, round === 1, state.outcomes);
}

/**
 * Between the semi-final losers, numbered as the final round. Only with at least two rounds
 * and when neither semi-final is a bye (3 entries: the lone semi-final loser is 3rd unplayed).
 */
function thirdPlaceFixture(
  state: Omit<KnockoutState, 'fixtures'>,
  rounds: readonly Fixture[][],
): Fixture[] {
  const semis = rounds.at(-2);
  if (!state.config.thirdPlace || semis === undefined || semis.some((f) => f.status === 'bye')) {
    return [];
  }
  const [a = null, b = null] = semis.map(loserOf);
  const { stageId } = state;
  const base = { id: thirdPlaceId(stageId), stageId, round: rounds.length, a, b };
  return [fixture(base, false, state.outcomes)];
}

/**
 * All fixtures, round by round, from the draw and the results: round 1 pairs positions
 * 2m − 1 / 2m; the winner of r-m plays in (r + 1)-ceil(m/2), side A for odd m, B for even.
 */
function buildFixtures(state: Omit<KnockoutState, 'fixtures'>): Fixture[] {
  const rounds: Fixture[][] = [];
  for (let r = 1, count = state.draw.length / 2; count >= 1; r += 1, count /= 2) {
    const feeders = rounds.at(-1) ?? [];
    rounds.push(Array.from({ length: count }, (_, i) => roundFixture(state, r, i, feeders)));
  }
  return [...rounds.flat(), ...thirdPlaceFixture(state, rounds)];
}

function validateEntries(entries: readonly SeededEntry[]): InitializeError | null {
  if (entries.length < 2)
    return domainError('ENTRIES_INVALID', { reason: 'too-few', entries: entries.length } as const);
  if (new Set(entries.map((e) => e.entryId)).size !== entries.length) {
    return domainError('ENTRIES_INVALID', { reason: 'duplicate-entry' } as const);
  }
  const seen = new Set<number>();
  for (const { seed } of entries) {
    if (seen.has(seed))
      return domainError('ENTRIES_INVALID', { reason: 'duplicate-seed', seed } as const);
    seen.add(seed);
  }
  return null;
}

function initialize(
  stageId: StageId,
  entries: readonly SeededEntry[],
  config: KnockoutConfig,
  random: RandomSource,
): Result<KnockoutState, InitializeError> {
  const invalid = validateEntries(entries);
  if (invalid !== null) return err(invalid);
  const { draw, notes } = drawBracket(entries, random);
  const base = { stageId, config: { ...config }, draw, drawNotes: notes, outcomes: {} };
  return ok({ ...base, fixtures: buildFixtures(base) });
}

function applyResult(
  state: KnockoutState,
  result: FixtureResult,
): Result<KnockoutState, TournamentError> {
  const { fixtureId } = result;
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (target === undefined) return err(domainError('UNKNOWN_FIXTURE', { fixtureId }));
  if (target.outcome !== undefined) return err(domainError('DUPLICATE_RESULT', { fixtureId }));
  if (target.status !== 'ready') {
    return err(domainError('FIXTURE_NOT_READY', { fixtureId, status: target.status }));
  }
  const invalid = outcomeError(state.config.rules, fixtureId, result.outcome);
  if (invalid !== null) return err(invalid);
  const base = { ...state, outcomes: { ...state.outcomes, [fixtureId]: result.outcome } };
  return ok({ ...base, fixtures: buildFixtures(base) });
}

export const singleElimination: TournamentFormat<KnockoutConfig, KnockoutState> = {
  id: 'single-elimination',
  validateConfig: validateKnockoutConfig,
  matchRules: (config) => config.rules,
  initialize,
  fixtures: (state) => state.fixtures,
  pendingFixtures: (state) => state.fixtures.filter((f) => f.status === 'ready'),
  applyResult,
  standings: (state) =>
    knockoutStandings(
      state.fixtures,
      thirdPlaceId(state.stageId),
      state.config.rules.pointsPerGame,
    ),
  isComplete: (state) => state.fixtures.every((f) => f.status === 'done' || f.status === 'bye'),
  drawNotes: (state) => state.drawNotes,
};
