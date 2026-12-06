import { describe, expect, it } from 'vitest';
import { seededRandom, shuffle } from '../../../shared/random.js';
import type { GamesToWin, MatchOutcome, MatchRules } from '../../../scoring/index.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId, FixtureId, StageId } from '../../ids.js';
import { roundRobinGroups, type RoundRobinState } from './format.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});
const legacy = (gamesToWin: GamesToWin): MatchRules => ({
  ...ittf(gamesToWin),
  pointsPerGame: 21,
  servesPerTurn: 5,
});

const stage = 'st1' as StageId;
const entries = (n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `e${i + 1}` as EntryId, seed: i + 1 }));
const walkover: MatchOutcome = { kind: 'walkover', winner: 'A' };

function init(n: number, config: unknown, seed = 's'): RoundRobinState {
  const cfg = roundRobinGroups.validateConfig(config);
  if (!cfg.ok) throw new Error(`config: ${cfg.error.code}`);
  const res = roundRobinGroups.initialize(stage, entries(n), cfg.value, seededRandom(seed));
  if (!res.ok) throw new Error(`init: ${res.error.code}`);
  return res.value;
}

const base = { qualifiersPerGroup: 2, rules: ittf(2) };

describe('roundRobinGroups.validateConfig', () => {
  it('has id round-robin-groups', () => {
    expect(roundRobinGroups.id).toBe('round-robin-groups');
  });

  it('gives the stage match rules from the config', () => {
    const cfg = roundRobinGroups.validateConfig({ ...base, rules: legacy(3), groupCount: 1 });
    if (!cfg.ok) throw new Error(cfg.error.code);
    expect(roundRobinGroups.matchRules(cfg.value)).toEqual(cfg.value.rules);
    expect(roundRobinGroups.matchRules(cfg.value)).toEqual(legacy(3));
  });

  it('accepts groupCount', () => {
    expect(roundRobinGroups.validateConfig({ ...base, groupCount: 3 })).toEqual({
      ok: true,
      value: { ...base, groupCount: 3 },
    });
  });

  it('accepts 21-point rules and keeps a fresh copy of the validated rules', () => {
    const config = { ...base, rules: { ...legacy(3), extra: 1 }, groupCount: 1 };
    const res = roundRobinGroups.validateConfig(config);
    expect(res).toEqual({ ok: true, value: { ...base, rules: legacy(3), groupCount: 1 } });
    expect(res.ok && res.value.rules).not.toBe(config.rules);
  });

  it('ignores the old loose gamesToWin / pointsPerGame fields', () => {
    expect(
      roundRobinGroups.validateConfig({ ...base, gamesToWin: 4, pointsPerGame: 21, groupCount: 1 }),
    ).toEqual({ ok: true, value: { ...base, groupCount: 1 } });
  });

  it('accepts groupSize', () => {
    expect(roundRobinGroups.validateConfig({ ...base, groupSize: 4 })).toEqual({
      ok: true,
      value: { ...base, groupSize: 4 },
    });
  });

  it.each([
    ['both counts', { ...base, groupCount: 2, groupSize: 4 }, 'groupCount'],
    ['neither count', { ...base }, 'groupCount'],
    ['group size 1', { ...base, groupSize: 1 }, 'groupSize'],
    ['fractional size', { ...base, groupSize: 2.5 }, 'groupSize'],
    ['group count 0', { ...base, groupCount: 0 }, 'groupCount'],
    ['fractional count', { ...base, groupCount: 1.5 }, 'groupCount'],
    [
      'qualifiers 0',
      { qualifiersPerGroup: 0, rules: ittf(2), groupCount: 2 },
      'qualifiersPerGroup',
    ],
    [
      'qualifiers fractional',
      { qualifiersPerGroup: 1.5, rules: ittf(2), groupCount: 2 },
      'qualifiersPerGroup',
    ],
    ['missing rules', { qualifiersPerGroup: 1, groupCount: 2 }, 'rules'],
    ['rules not an object', { qualifiersPerGroup: 1, groupCount: 2, rules: 3 }, 'rules'],
    ['rules an array', { qualifiersPerGroup: 1, groupCount: 2, rules: [] }, 'rules'],
    [
      'bad gamesToWin',
      { ...base, groupCount: 2, rules: ittf(5 as GamesToWin) },
      'rules.gamesToWin',
    ],
    [
      'bad pointsPerGame',
      { ...base, groupCount: 2, rules: { ...ittf(2), pointsPerGame: 15 } },
      'rules.pointsPerGame',
    ],
    [
      'serves not matching the points',
      { ...base, groupCount: 2, rules: { ...ittf(2), servesPerTurn: 5 } },
      'rules.servesPerTurn',
    ],
    [
      'old loose fields only',
      { qualifiersPerGroup: 1, gamesToWin: 2, pointsPerGame: 11, groupCount: 2 },
      'rules',
    ],
    ['not an object', 42, 'config'],
    ['null', null, 'config'],
  ])('rejects %s with CONFIG_INVALID naming the field', (_name, input, field) => {
    expect(roundRobinGroups.validateConfig(input)).toEqual({
      ok: false,
      error: { code: 'CONFIG_INVALID', details: { field } },
    });
  });
});

describe('roundRobinGroups.initialize', () => {
  const run = (n: number, config: Record<string, unknown>) => {
    const cfg = roundRobinGroups.validateConfig(config);
    if (!cfg.ok) throw new Error('config');
    return roundRobinGroups.initialize(stage, entries(n), cfg.value, seededRandom('s'));
  };

  it('rejects qualifiersPerGroup not below the smallest group with CONFIG_INVALID', () => {
    const res = run(8, { qualifiersPerGroup: 4, rules: ittf(2), groupCount: 2 });
    expect(res).toEqual({
      ok: false,
      error: { code: 'CONFIG_INVALID', details: { field: 'qualifiersPerGroup', smallestGroup: 4 } },
    });
  });

  it('measures the smallest group, not the largest', () => {
    // 9 entries / 2 groups: sizes 5 and 4; q = 4 is not below 4.
    const res = run(9, { qualifiersPerGroup: 4, rules: ittf(2), groupCount: 2 });
    expect(res.ok).toBe(false);
    expect(run(9, { qualifiersPerGroup: 3, rules: ittf(2), groupCount: 2 }).ok).toBe(true);
  });

  it('rejects fewer than 2 entries per group with ENTRIES_INVALID', () => {
    const res = run(5, { ...base, qualifiersPerGroup: 1, groupCount: 3 });
    expect(res).toMatchObject({ ok: false, error: { code: 'ENTRIES_INVALID' } });
  });

  it('rejects a groupCount below 1 that skipped validateConfig with ENTRIES_INVALID', () => {
    const res = roundRobinGroups.initialize(
      stage,
      entries(4),
      { ...base, groupCount: 0 },
      seededRandom('s'),
    );
    expect(res).toEqual({
      ok: false,
      error: {
        code: 'ENTRIES_INVALID',
        details: { reason: 'too-few', entries: 4, groupCount: 0 },
      },
    });
  });

  it('rejects too few entries per group via the groupSize path with ENTRIES_INVALID', () => {
    // 5 entries, groupSize 2 -> ceil(5 / 2) = 3 groups, which need at least 6 entries.
    const res = run(5, { qualifiersPerGroup: 1, rules: ittf(2), groupSize: 2 });
    expect(res).toEqual({
      ok: false,
      error: {
        code: 'ENTRIES_INVALID',
        details: { reason: 'too-few', entries: 5, groupCount: 3 },
      },
    });
  });

  it('stores a copy of the config', () => {
    const cfg = roundRobinGroups.validateConfig({ ...base, groupCount: 1 });
    if (!cfg.ok) throw new Error('config');
    const res = roundRobinGroups.initialize(stage, entries(4), cfg.value, seededRandom('s'));
    if (!res.ok) throw new Error('init');
    expect(res.value.config).toEqual(cfg.value);
    expect(res.value.config).not.toBe(cfg.value);
  });

  it('derives groupCount = ceil(n / groupSize)', () => {
    const state = init(13, {
      qualifiersPerGroup: 1,
      rules: ittf(2),
      groupSize: 4,
    });
    expect(state.groups).toHaveLength(4);
    expect(state.groups.map((g) => g.entries.length)).toEqual([3, 3, 3, 4]); // seed 13 lands in the 4th (reversed) row, so group 4;
  });

  it('rejects duplicate entry ids with ENTRIES_INVALID', () => {
    const cfg = roundRobinGroups.validateConfig({ ...base, qualifiersPerGroup: 1, groupCount: 1 });
    if (!cfg.ok) throw new Error('config');
    const dup = [entries(2)[0] as SeededEntry, { ...(entries(2)[0] as SeededEntry), seed: 2 }];
    const res = roundRobinGroups.initialize(stage, dup, cfg.value, seededRandom('s'));
    expect(res).toEqual({
      ok: false,
      error: { code: 'ENTRIES_INVALID', details: { reason: 'duplicate-entry' } },
    });
  });

  it('snake-seeds groups g1.. in seed order', () => {
    const state = init(12, { ...base, groupCount: 3 });
    expect(state.groups.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(state.groups[0]?.entries).toEqual(['e1', 'e6', 'e7', 'e12']);
  });

  it('creates ready fixtures with ids <stage>-g<g>-r<r>-m<m> and group ids', () => {
    const state = init(4, {
      qualifiersPerGroup: 1,
      rules: ittf(2),
      groupCount: 1,
    });
    const fixtures = roundRobinGroups.fixtures(state);
    expect(fixtures).toHaveLength(6);
    expect(fixtures.every((f) => f.status === 'ready' && f.groupId === 'g1')).toBe(true);
    expect(fixtures.map((f) => f.id)).toEqual([
      'st1-g1-r1-m1',
      'st1-g1-r1-m2',
      'st1-g1-r2-m1',
      'st1-g1-r2-m2',
      'st1-g1-r3-m1',
      'st1-g1-r3-m2',
    ]);
    expect(fixtures.map((f) => f.round)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(roundRobinGroups.pendingFixtures(state)).toHaveLength(6);
  });

  it('puts the qualifier-boundary pair in the last round of each group', () => {
    const state = init(8, { ...base, groupCount: 2 });
    for (const g of state.groups) {
      const last = roundRobinGroups
        .fixtures(state)
        .filter((f) => f.groupId === g.id && f.round === 3)
        .map((f) => [f.a, f.b].sort().join('|'));
      expect(last).toContain([g.entries[1], g.entries[2]].sort().join('|'));
    }
  });

  it('skips bye pairings for odd groups', () => {
    const state = init(6, {
      qualifiersPerGroup: 1,
      rules: ittf(2),
      groupCount: 2,
    });
    expect(roundRobinGroups.fixtures(state)).toHaveLength(6);
    expect(roundRobinGroups.fixtures(state).every((f) => f.a !== null && f.b !== null)).toBe(true);
  });

  it('draws one lotSeed per group in group order: same seed equal, other seed different', () => {
    const cfg = { ...base, groupCount: 3 };
    const seeds = (s: string): number[] => init(12, cfg, s).groups.map((g) => g.lotSeed);
    expect(seeds('a')).toEqual(seeds('a'));
    expect(seeds('a')).not.toEqual(seeds('b'));
    const r = seededRandom('a');
    expect(seeds('a')).toEqual([r.nextInt(2 ** 31), r.nextInt(2 ** 31), r.nextInt(2 ** 31)]);
  });
});

describe('roundRobinGroups.applyResult', () => {
  const cfg = { qualifiersPerGroup: 1, rules: ittf(2), groupCount: 1 };
  const fid = (s: string): FixtureId => s as FixtureId;

  it('stores the outcome and marks the fixture done without mutating the input', () => {
    const state = init(3, cfg);
    const before = roundRobinGroups.fixtures(state).map((f) => ({ ...f }));
    const res = roundRobinGroups.applyResult(state, {
      fixtureId: fid('st1-g1-r1-m1'),
      outcome: walkover,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const done = roundRobinGroups.fixtures(res.value).find((f) => f.id === 'st1-g1-r1-m1');
    expect(done).toMatchObject({ status: 'done', outcome: walkover });
    expect(roundRobinGroups.pendingFixtures(res.value)).toHaveLength(2);
    expect(roundRobinGroups.fixtures(state)).toEqual(before);
  });

  it('leaves the other fixtures untouched', () => {
    const state = init(3, cfg);
    const res = roundRobinGroups.applyResult(state, {
      fixtureId: fid('st1-g1-r1-m1'),
      outcome: walkover,
    });
    if (!res.ok) throw new Error('apply');
    const others = (st: RoundRobinState) =>
      roundRobinGroups.fixtures(st).filter((f) => f.id !== 'st1-g1-r1-m1');
    expect(others(res.value)).toEqual(others(state));
    expect(others(res.value).every((f) => f.status === 'ready' && f.outcome === undefined)).toBe(
      true,
    );
  });

  it('rejects an unknown fixture with UNKNOWN_FIXTURE', () => {
    const res = roundRobinGroups.applyResult(init(3, cfg), {
      fixtureId: fid('nope'),
      outcome: walkover,
    });
    expect(res).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_FIXTURE', details: { fixtureId: 'nope' } },
    });
  });

  it('rejects a second result with DUPLICATE_RESULT', () => {
    const first = roundRobinGroups.applyResult(init(3, cfg), {
      fixtureId: fid('st1-g1-r1-m1'),
      outcome: walkover,
    });
    if (!first.ok) throw new Error('first');
    const second = roundRobinGroups.applyResult(first.value, {
      fixtureId: fid('st1-g1-r1-m1'),
      outcome: walkover,
    });
    expect(second).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_RESULT', details: { fixtureId: 'st1-g1-r1-m1' } },
    });
  });

  it.each([
    [
      'a winner contradicting its games (0:3 for A)',
      {
        kind: 'played',
        winner: 'A',
        games: [
          [3, 11],
          [3, 11],
          [3, 11],
        ],
      },
      { game: 2, problem: 'winner-mismatch' },
    ],
    [
      'a best-of-1 result in a best-of-5 stage',
      { kind: 'played', winner: 'A', games: [[11, 0]] },
      { game: 1, problem: 'not-decided' },
    ],
    [
      'a negative score',
      { kind: 'played', winner: 'A', games: [[99, -4]] },
      { game: 0, problem: 'score' },
    ],
    [
      'a retirement after the match was decided',
      {
        kind: 'retired',
        winner: 'A',
        games: [
          [11, 0],
          [11, 0],
          [11, 0],
        ],
      },
      { game: 2, problem: 'after-decided' },
    ],
  ] as const)(
    'rejects %s with RESULT_INVALID and stores nothing',
    (_name, outcome: MatchOutcome, problem) => {
      const state = init(3, { ...cfg, rules: ittf(3) });
      const res = roundRobinGroups.applyResult(state, { fixtureId: fid('st1-g1-r1-m1'), outcome });
      expect(res).toEqual({
        ok: false,
        error: { code: 'RESULT_INVALID', details: { fixtureId: 'st1-g1-r1-m1', ...problem } },
      });
    },
  );

  it('accepts a result valid under the stage rules', () => {
    const outcome: MatchOutcome = {
      kind: 'played',
      winner: 'B',
      games: [
        [5, 11],
        [11, 9],
        [9, 11],
      ],
    };
    const res = roundRobinGroups.applyResult(init(3, cfg), {
      fixtureId: fid('st1-g1-r1-m1'),
      outcome,
    });
    expect(res.ok).toBe(true);
  });

  it('is complete only when every fixture is done', () => {
    let state = init(3, cfg);
    expect(roundRobinGroups.isComplete(state)).toBe(false);
    for (const f of roundRobinGroups.fixtures(state)) {
      const res = roundRobinGroups.applyResult(state, { fixtureId: f.id, outcome: walkover });
      if (!res.ok) throw new Error('apply');
      state = res.value;
    }
    expect(roundRobinGroups.isComplete(state)).toBe(true);
  });
});

describe('roundRobinGroups.standings', () => {
  const apply = (
    state: RoundRobinState,
    a: string,
    b: string,
    winner: 'a' | 'b',
  ): RoundRobinState => {
    const f = roundRobinGroups
      .fixtures(state)
      .find((x) => [x.a, x.b].sort().join() === [a, b].sort().join());
    if (f === undefined) throw new Error(`no fixture ${a}-${b}`);
    const winnerId = winner === 'a' ? a : b;
    const outcome: MatchOutcome = {
      kind: 'played',
      winner: f.a === winnerId ? 'A' : 'B',
      games:
        f.a === winnerId
          ? [
              [11, 5],
              [5, 11],
              [11, 5],
            ]
          : [
              [5, 11],
              [11, 5],
              [5, 11],
            ],
    };
    const res = roundRobinGroups.applyResult(state, { fixtureId: f.id, outcome });
    if (!res.ok) throw new Error('apply');
    return res.value;
  };

  it('before any result: every group ranked by lot, rank 1..n, groupId set, zero stats', () => {
    const state = init(4, {
      qualifiersPerGroup: 1,
      rules: ittf(2),
      groupCount: 2,
    });
    const s = roundRobinGroups.standings(state);
    expect(s.map((x) => [x.groupId, x.rank])).toEqual([
      ['g1', 1],
      ['g1', 2],
      ['g2', 1],
      ['g2', 2],
    ]);
    expect(
      s
        .filter((x) => x.groupId === 'g1')
        .map((x) => x.entryId)
        .sort(),
    ).toEqual(['e1', 'e4']);
    expect(s.every((x) => x.played === 0 && x.decidedBy === 'lot')).toBe(true);
  });

  it('ranks each group from its own results', () => {
    let state = init(6, { qualifiersPerGroup: 1, rules: ittf(2), groupCount: 2 });
    // g1 = e1, e4, e5; g2 = e2, e3, e6
    state = apply(state, 'e5', 'e1', 'a');
    state = apply(state, 'e3', 'e6', 'b');
    const s = roundRobinGroups.standings(state);
    expect(s.map((x) => [x.groupId, x.entryId, x.matchPoints, x.decidedBy])).toEqual([
      ['g1', 'e5', 2, 'matchPoints'],
      ['g1', 'e1', 1, 'matchPoints'],
      ['g1', 'e4', 0, 'matchPoints'],
      ['g2', 'e6', 2, 'matchPoints'],
      ['g2', 'e3', 1, 'matchPoints'],
      ['g2', 'e2', 0, 'matchPoints'],
    ]);
    expect(s[0]).toMatchObject({
      played: 1,
      won: 1,
      gamesWon: 2,
      gamesLost: 1,
      pointsWon: 27,
      pointsLost: 21,
    });
  });

  it("draws each group's lots from its lotSeed and the sorted tied ids", () => {
    let state = init(3, { qualifiersPerGroup: 1, rules: ittf(2), groupCount: 1 });
    state = apply(state, 'e1', 'e2', 'a');
    state = apply(state, 'e2', 'e3', 'a');
    state = apply(state, 'e3', 'e1', 'a');
    const group = state.groups[0];
    if (group === undefined) throw new Error('group');
    const sorted = [...group.entries].sort();
    const expected = shuffle(sorted, seededRandom(`${group.lotSeed}/${sorted.join(',')}`));
    const s = roundRobinGroups.standings(state);
    expect(s.map((x) => x.entryId)).toEqual(expected);
    expect(s.every((x) => x.decidedBy === 'lot')).toBe(true);
  });

  it('marks lot-decided rows provisional while their group has a fixture without a result', () => {
    const fresh = init(3, { qualifiersPerGroup: 1, rules: ittf(2), groupCount: 1 });
    const empty = roundRobinGroups.standings(fresh);
    expect(empty.map((x) => [x.decidedBy, x.provisional])).toEqual([
      ['lot', true],
      ['lot', true],
      ['lot', true],
    ]);
    // e1 beats both: e2 and e3 tie on 1 point with no match between them → a lot, e2-e3 unplayed.
    let state = apply(fresh, 'e1', 'e2', 'a');
    state = apply(state, 'e1', 'e3', 'a');
    const partial = roundRobinGroups.standings(state);
    expect(partial.map((x) => [x.entryId, x.decidedBy, x.provisional])).toEqual([
      ['e1', 'matchPoints', false],
      ...partial.slice(1).map((x) => [x.entryId, 'lot', true]),
    ]);
  });

  it('keeps a lot final once its group is complete', () => {
    let state = init(3, { qualifiersPerGroup: 1, rules: ittf(2), groupCount: 1 });
    state = apply(state, 'e1', 'e2', 'a');
    state = apply(state, 'e2', 'e3', 'a');
    state = apply(state, 'e3', 'e1', 'a');
    const s = roundRobinGroups.standings(state);
    expect(s.map((x) => [x.decidedBy, x.provisional])).toEqual([
      ['lot', false],
      ['lot', false],
      ['lot', false],
    ]);
  });

  it('marks no row provisional when no lot decides it', () => {
    let state = init(3, { qualifiersPerGroup: 1, rules: ittf(2), groupCount: 1 });
    state = apply(state, 'e1', 'e2', 'a');
    expect(roundRobinGroups.standings(state).map((x) => x.provisional)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('credits a walkover with the configured gamesToWin', () => {
    const state = init(3, {
      qualifiersPerGroup: 1,
      rules: ittf(3),
      groupCount: 1,
    });
    const res = roundRobinGroups.applyResult(state, {
      fixtureId: 'st1-g1-r1-m1' as FixtureId,
      outcome: walkover,
    });
    if (!res.ok) throw new Error('apply');
    const top = roundRobinGroups.standings(res.value)[0];
    expect(top).toMatchObject({
      matchPoints: 2,
      gamesWon: 3,
      gamesLost: 0,
      decidedBy: 'matchPoints',
    });
  });
});
