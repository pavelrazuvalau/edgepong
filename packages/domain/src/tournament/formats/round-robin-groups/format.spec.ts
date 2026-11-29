import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../../shared/random.js';
import type { MatchOutcome } from '../../../scoring/index.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId, FixtureId, StageId } from '../../ids.js';
import { roundRobinGroups, type RoundRobinState } from './format.js';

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

const base = { qualifiersPerGroup: 2, gamesToWin: 2 };

describe('roundRobinGroups.validateConfig', () => {
  it('has id round-robin-groups', () => {
    expect(roundRobinGroups.id).toBe('round-robin-groups');
  });

  it('accepts groupCount', () => {
    expect(roundRobinGroups.validateConfig({ ...base, groupCount: 3 })).toEqual({
      ok: true,
      value: { ...base, groupCount: 3 },
    });
  });

  it('accepts groupSize', () => {
    expect(roundRobinGroups.validateConfig({ ...base, groupSize: 4 })).toEqual({
      ok: true,
      value: { ...base, groupSize: 4 },
    });
  });

  it.each([
    ['both counts', { ...base, groupCount: 2, groupSize: 4 }],
    ['neither count', { ...base }],
    ['group size 1', { ...base, groupSize: 1 }],
    ['group count 0', { ...base, groupCount: 0 }],
    ['fractional count', { ...base, groupCount: 1.5 }],
    ['qualifiers 0', { qualifiersPerGroup: 0, gamesToWin: 2, groupCount: 2 }],
    ['qualifiers fractional', { qualifiersPerGroup: 1.5, gamesToWin: 2, groupCount: 2 }],
    ['bad gamesToWin', { qualifiersPerGroup: 1, gamesToWin: 5, groupCount: 2 }],
    ['missing gamesToWin', { qualifiersPerGroup: 1, groupCount: 2 }],
    ['not an object', 42],
    ['null', null],
  ])('rejects %s with CONFIG_INVALID', (_name, input) => {
    const res = roundRobinGroups.validateConfig(input);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('CONFIG_INVALID');
  });
});

describe('roundRobinGroups.initialize', () => {
  const run = (n: number, config: Record<string, unknown>) => {
    const cfg = roundRobinGroups.validateConfig(config);
    if (!cfg.ok) throw new Error('config');
    return roundRobinGroups.initialize(stage, entries(n), cfg.value, seededRandom('s'));
  };

  it('rejects qualifiersPerGroup not below the smallest group with CONFIG_INVALID', () => {
    const res = run(8, { qualifiersPerGroup: 4, gamesToWin: 2, groupCount: 2 });
    expect(res).toEqual({
      ok: false,
      error: { code: 'CONFIG_INVALID', details: { field: 'qualifiersPerGroup', smallestGroup: 4 } },
    });
  });

  it('measures the smallest group, not the largest', () => {
    // 9 entries / 2 groups: sizes 5 and 4; q = 4 is not below 4.
    const res = run(9, { qualifiersPerGroup: 4, gamesToWin: 2, groupCount: 2 });
    expect(res.ok).toBe(false);
    expect(run(9, { qualifiersPerGroup: 3, gamesToWin: 2, groupCount: 2 }).ok).toBe(true);
  });

  it('rejects fewer than 2 entries per group with ENTRIES_INVALID', () => {
    const res = run(5, { ...base, qualifiersPerGroup: 1, groupCount: 3 });
    expect(res).toMatchObject({ ok: false, error: { code: 'ENTRIES_INVALID' } });
  });

  it('derives groupCount = ceil(n / groupSize)', () => {
    const state = init(13, { qualifiersPerGroup: 1, gamesToWin: 2, groupSize: 4 });
    expect(state.groups).toHaveLength(4);
    expect(state.groups.map((g) => g.entries.length)).toEqual([3, 3, 3, 4]); // seed 13 lands in the 4th (reversed) row, so group 4;
  });

  it('rejects duplicate entry ids with ENTRIES_INVALID', () => {
    const cfg = roundRobinGroups.validateConfig({ ...base, qualifiersPerGroup: 1, groupCount: 1 });
    if (!cfg.ok) throw new Error('config');
    const dup = [entries(2)[0] as SeededEntry, { ...(entries(2)[0] as SeededEntry), seed: 2 }];
    const res = roundRobinGroups.initialize(stage, dup, cfg.value, seededRandom('s'));
    expect(res).toMatchObject({ ok: false, error: { code: 'ENTRIES_INVALID' } });
  });

  it('snake-seeds groups g1.. in seed order', () => {
    const state = init(12, { ...base, groupCount: 3 });
    expect(state.groups.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(state.groups[0]?.entries).toEqual(['e1', 'e6', 'e7', 'e12']);
  });

  it('creates ready fixtures with ids <stage>-g<g>-r<r>-m<m> and group ids', () => {
    const state = init(4, { qualifiersPerGroup: 1, gamesToWin: 2, groupCount: 1 });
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
    const state = init(6, { qualifiersPerGroup: 1, gamesToWin: 2, groupCount: 2 });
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
  const cfg = { qualifiersPerGroup: 1, gamesToWin: 2, groupCount: 1 };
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

  it('rejects an unknown fixture with UNKNOWN_FIXTURE', () => {
    const res = roundRobinGroups.applyResult(init(3, cfg), {
      fixtureId: fid('nope'),
      outcome: walkover,
    });
    expect(res).toMatchObject({ ok: false, error: { code: 'UNKNOWN_FIXTURE' } });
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
    expect(second).toMatchObject({ ok: false, error: { code: 'DUPLICATE_RESULT' } });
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

describe('roundRobinGroups.standings (placeholder until Task 13)', () => {
  it('lists group entries in position order with zeroed stats', () => {
    const state = init(4, { qualifiersPerGroup: 1, gamesToWin: 2, groupCount: 2 });
    const s = roundRobinGroups.standings(state);
    expect(s.map((x) => [x.groupId, x.entryId, x.rank])).toEqual([
      ['g1', 'e1', 1],
      ['g1', 'e4', 2],
      ['g2', 'e2', 1],
      ['g2', 'e3', 2],
    ]);
    expect(s[0]).toMatchObject({ played: 0, matchPoints: 0, decidedBy: null });
  });
});
