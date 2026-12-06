import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchOutcome, MatchRules } from '../../../scoring/index.js';
import { seededRandom } from '../../../shared/random.js';
import type { Fixture, SeededEntry } from '../../format.js';
import type { EntryId, FixtureId, StageId } from '../../ids.js';
import { singleElimination, type KnockoutState } from './format.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const stage = 'ko' as StageId;
const entries = (n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `e${i + 1}` as EntryId, seed: i + 1 }));
const winA: MatchOutcome = {
  kind: 'played',
  winner: 'A',
  games: [
    [11, 5],
    [11, 7],
  ],
};
const walkoverB: MatchOutcome = { kind: 'walkover', winner: 'B' };
const fid = (s: string): FixtureId => `ko-${s}` as FixtureId;

function init(n: number, thirdPlace = false, seed = 's'): KnockoutState {
  const res = singleElimination.initialize(
    stage,
    entries(n),
    { thirdPlace, rules: ittf(2) },
    seededRandom(seed),
  );
  if (!res.ok) throw new Error(`init: ${res.error.code}`);
  return res.value;
}

function apply(state: KnockoutState, id: string, outcome: MatchOutcome = winA): KnockoutState {
  const res = singleElimination.applyResult(state, { fixtureId: fid(id), outcome });
  if (!res.ok) throw new Error(`apply ${id}: ${res.error.code}`);
  return res.value;
}

const byId = (state: KnockoutState, id: string): Fixture => {
  const f = singleElimination.fixtures(state).find((x) => x.id === fid(id));
  if (f === undefined) throw new Error(`no fixture ${id}`);
  return f;
};

describe('singleElimination.matchRules', () => {
  it('gives the stage match rules from the config', () => {
    const config = { thirdPlace: true, rules: { ...ittf(3), pointsPerGame: 21 as const } };
    expect(singleElimination.matchRules(config)).toEqual(config.rules);
  });
});

describe('singleElimination: config and entries', () => {
  it('has id single-elimination and validates its config', () => {
    expect(singleElimination.id).toBe('single-elimination');
    expect(singleElimination.validateConfig({ thirdPlace: true, rules: ittf(2) })).toEqual({
      ok: true,
      value: { thirdPlace: true, rules: ittf(2) },
    });
  });

  it.each([0, 1])('rejects %i entries with ENTRIES_INVALID', (n) => {
    expect(
      singleElimination.initialize(
        stage,
        entries(n),
        { thirdPlace: false, rules: ittf(2) },
        seededRandom('s'),
      ),
    ).toEqual({
      ok: false,
      error: { code: 'ENTRIES_INVALID', details: { reason: 'too-few', entries: n } },
    });
  });

  it('rejects duplicate entry ids', () => {
    const list = [...entries(2), { entryId: 'e1' as EntryId, seed: 3 }];
    expect(
      singleElimination.initialize(
        stage,
        list,
        { thirdPlace: false, rules: ittf(2) },
        seededRandom('s'),
      ),
    ).toEqual({
      ok: false,
      error: { code: 'ENTRIES_INVALID', details: { reason: 'duplicate-entry' } },
    });
  });

  it('rejects duplicate seeds', () => {
    const list = [...entries(2), { entryId: 'e3' as EntryId, seed: 2 }];
    expect(
      singleElimination.initialize(
        stage,
        list,
        { thirdPlace: false, rules: ittf(2) },
        seededRandom('s'),
      ),
    ).toEqual({
      ok: false,
      error: { code: 'ENTRIES_INVALID', details: { reason: 'duplicate-seed', seed: 2 } },
    });
  });

  it('copies the config', () => {
    const config = { thirdPlace: true, rules: ittf(2) } as const;
    const res = singleElimination.initialize(stage, entries(4), config, seededRandom('s'));
    expect(res.ok && res.value.config).toEqual(config);
    expect(res.ok && res.value.config).not.toBe(config);
  });
});

describe('singleElimination: draw notes', () => {
  it('keeps the draw notes in the state and reports them through drawNotes', () => {
    const res = singleElimination.initialize(
      stage,
      [
        { entryId: 'e1' as EntryId, seed: 1, separationKey: 'k' },
        { entryId: 'e2' as EntryId, seed: 2, separationKey: 'k' },
        { entryId: 'e3' as EntryId, seed: 3, separationKey: 'k' },
        { entryId: 'e4' as EntryId, seed: 4 },
      ],
      { thirdPlace: false, rules: ittf(2) },
      seededRandom('s'),
    );
    if (!res.ok) throw new Error('init');
    const notes = { relaxed: [{ kind: 'firstRound', level: 2, reason: 'impossible' }] };
    expect(res.value.drawNotes).toEqual(notes);
    expect(singleElimination.drawNotes?.(res.value)).toEqual(notes);
  });

  it('has empty draw notes when every level holds', () => {
    expect(init(5).drawNotes).toEqual({ relaxed: [] });
  });
});

describe('singleElimination: results are validated against the stage rules', () => {
  it.each([
    [
      'a winner contradicting its games',
      {
        kind: 'played',
        winner: 'B',
        games: [
          [11, 5],
          [11, 7],
        ],
      },
      { game: 1, problem: 'winner-mismatch' },
    ],
    [
      'a best-of-1 result in a best-of-3 stage',
      { kind: 'played', winner: 'A', games: [[11, 0]] },
      { game: 1, problem: 'not-decided' },
    ],
    [
      'an impossible score',
      { kind: 'played', winner: 'A', games: [[99, -4]] },
      { game: 0, problem: 'score' },
    ],
  ] as const)('rejects %s with RESULT_INVALID', (_name, outcome: MatchOutcome, problem) => {
    const res = singleElimination.applyResult(init(8), { fixtureId: fid('r1-m1'), outcome });
    expect(res).toEqual({
      ok: false,
      error: { code: 'RESULT_INVALID', details: { fixtureId: 'ko-r1-m1', ...problem } },
    });
  });

  it('reports FIXTURE_NOT_READY before judging the outcome', () => {
    const outcome: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 0]] };
    const res = singleElimination.applyResult(init(8), { fixtureId: fid('r2-m1'), outcome });
    expect(res).toMatchObject({ ok: false, error: { code: 'FIXTURE_NOT_READY' } });
  });
});

describe('singleElimination: fixtures', () => {
  it('8 entries: 4 ready first-round matches, later rounds waiting', () => {
    const state = init(8);
    const fixtures = singleElimination.fixtures(state);
    expect(fixtures.map((f) => f.id)).toEqual(
      ['r1-m1', 'r1-m2', 'r1-m3', 'r1-m4', 'r2-m1', 'r2-m2', 'r3-m1'].map(fid),
    );
    expect(fixtures.map((f) => [f.round, f.status])).toEqual([
      [1, 'ready'],
      [1, 'ready'],
      [1, 'ready'],
      [1, 'ready'],
      [2, 'waiting'],
      [2, 'waiting'],
      [3, 'waiting'],
    ]);
    expect(byId(state, 'r1-m1')).toEqual({
      id: fid('r1-m1'),
      stageId: stage,
      round: 1,
      a: 'e1',
      b: state.draw[1],
      status: 'ready',
    });
    expect(byId(state, 'r2-m1')).toMatchObject({ a: null, b: null });
    expect(singleElimination.pendingFixtures(state)).toHaveLength(4);
    expect(singleElimination.isComplete(state)).toBe(false);
  });

  it('a bye fixture advances its entry immediately', () => {
    const state = init(6);
    expect(byId(state, 'r1-m1')).toEqual({
      id: fid('r1-m1'),
      stageId: stage,
      round: 1,
      a: 'e1',
      b: null,
      status: 'bye',
    });
    expect(byId(state, 'r1-m4')).toMatchObject({ a: null, b: 'e2', status: 'bye' });
    expect(byId(state, 'r2-m1')).toMatchObject({ a: 'e1', b: null, status: 'waiting' });
    expect(byId(state, 'r2-m2')).toMatchObject({ a: null, b: 'e2', status: 'waiting' });
    expect(singleElimination.pendingFixtures(state).map((f) => f.id)).toEqual([
      fid('r1-m2'),
      fid('r1-m3'),
    ]);
  });

  it('third place exists from the start when enabled, and not otherwise', () => {
    expect(byId(init(8, true), '3rd')).toEqual({
      id: fid('3rd'),
      stageId: stage,
      round: 3,
      a: null,
      b: null,
      status: 'waiting',
    });
    expect(singleElimination.fixtures(init(8, false)).map((f) => f.id)).not.toContain(fid('3rd'));
  });

  it('2 entries: a single final and no third place even when enabled', () => {
    const state = init(2, true);
    expect(singleElimination.fixtures(state)).toEqual([
      { id: fid('r1-m1'), stageId: stage, round: 1, a: 'e1', b: 'e2', status: 'ready' },
    ]);
  });

  it('3 entries: no third-place fixture when a semi-final is a bye', () => {
    const ids = singleElimination.fixtures(init(3, true)).map((f) => f.id);
    expect(ids).toEqual([fid('r1-m1'), fid('r1-m2'), fid('r2-m1')]);
  });
});

describe('singleElimination: applyResult and progression', () => {
  it('winner of m odd goes to side A, of m even to side B (walkover included)', () => {
    let state = init(8);
    const m1 = byId(state, 'r1-m1');
    const m2 = byId(state, 'r1-m2');
    state = apply(state, 'r1-m1', winA);
    expect(byId(state, 'r2-m1')).toMatchObject({ a: m1.a, b: null, status: 'waiting' });
    state = apply(state, 'r1-m2', walkoverB);
    expect(byId(state, 'r1-m2')).toMatchObject({ status: 'done', outcome: walkoverB });
    expect(byId(state, 'r2-m1')).toMatchObject({ a: m1.a, b: m2.b, status: 'ready' });
  });

  it('does not mutate the previous state', () => {
    const state = init(8);
    const before = structuredClone(state);
    apply(state, 'r1-m1');
    expect(state).toEqual(before);
  });

  it('a bye winner meets the winner of the next match', () => {
    let state = init(6);
    const m2 = byId(state, 'r1-m2');
    state = apply(state, 'r1-m2', walkoverB);
    expect(byId(state, 'r2-m1')).toMatchObject({ a: 'e1', b: m2.b, status: 'ready' });
  });

  it('third place takes both semi-final losers and completes the stage', () => {
    let state = init(4, true);
    const s1 = byId(state, 'r1-m1');
    const s2 = byId(state, 'r1-m2');
    state = apply(apply(state, 'r1-m1', winA), 'r1-m2', walkoverB);
    expect(byId(state, '3rd')).toMatchObject({ a: s1.b, b: s2.a, status: 'ready' });
    expect(byId(state, 'r2-m1')).toMatchObject({ a: s1.a, b: s2.b, status: 'ready' });
    state = apply(state, 'r2-m1');
    expect(singleElimination.isComplete(state)).toBe(false);
    state = apply(state, '3rd');
    expect(singleElimination.isComplete(state)).toBe(true);
    expect(singleElimination.pendingFixtures(state)).toEqual([]);
  });

  it('completes after the final without third place', () => {
    const state = apply(apply(apply(init(4), 'r1-m1'), 'r1-m2'), 'r2-m1');
    expect(singleElimination.isComplete(state)).toBe(true);
  });

  it('rejects a result for a waiting fixture with FIXTURE_NOT_READY', () => {
    expect(
      singleElimination.applyResult(init(8), { fixtureId: fid('r2-m1'), outcome: winA }),
    ).toEqual({
      ok: false,
      error: { code: 'FIXTURE_NOT_READY', details: { fixtureId: 'ko-r2-m1', status: 'waiting' } },
    });
  });

  it('rejects a result for a bye fixture with FIXTURE_NOT_READY', () => {
    expect(
      singleElimination.applyResult(init(6), { fixtureId: fid('r1-m1'), outcome: winA }),
    ).toEqual({
      ok: false,
      error: { code: 'FIXTURE_NOT_READY', details: { fixtureId: 'ko-r1-m1', status: 'bye' } },
    });
  });

  it('rejects an unknown fixture and a duplicate result', () => {
    expect(
      singleElimination.applyResult(init(4), { fixtureId: fid('r9-m1'), outcome: winA }),
    ).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_FIXTURE', details: { fixtureId: 'ko-r9-m1' } },
    });
    expect(
      singleElimination.applyResult(apply(init(4), 'r1-m1'), {
        fixtureId: fid('r1-m1'),
        outcome: winA,
      }),
    ).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_RESULT', details: { fixtureId: 'ko-r1-m1' } },
    });
  });
});
