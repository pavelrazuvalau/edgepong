import { describe, expect, it } from 'vitest';
import type { GamesToWin, MatchOutcome, MatchRules } from '../../../scoring/index.js';
import { seededRandom } from '../../../shared/random.js';
import type { SeededEntry, Slot } from '../../format.js';
import type { EntryId, StageId } from '../../ids.js';
import { roundRobinGroups, type RoundRobinState } from './format.js';

const ittf = (gamesToWin: GamesToWin): MatchRules => ({
  gamesToWin,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
});

const stage = 'grp' as StageId;
const entries = (n: number): SeededEntry[] =>
  Array.from({ length: n }, (_, i) => ({ entryId: `e${i + 1}` as EntryId, seed: i + 1 }));
const winA: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 5]] };
const advancement = roundRobinGroups.advancement;
if (advancement === undefined) throw new Error('round-robin-groups must support advancement');

function init(n: number, groupCount: number): RoundRobinState {
  const cfg = roundRobinGroups.validateConfig({
    groupCount,
    qualifiersPerGroup: 1,
    rules: ittf(1),
  });
  if (!cfg.ok) throw new Error(`config: ${cfg.error.code}`);
  const res = roundRobinGroups.initialize(stage, entries(n), cfg.value, seededRandom('adv'));
  if (!res.ok) throw new Error(`init: ${res.error.code}`);
  return res.value;
}

/** Plays the fixtures of `groupId` but the last `leave`, side A (the better position) winning. */
function playGroup(state: RoundRobinState, groupId: string, leave = 0): RoundRobinState {
  const fixtures = state.fixtures.filter((f) => f.groupId === groupId);
  return fixtures.slice(0, fixtures.length - leave).reduce((s, f) => {
    const r = roundRobinGroups.applyResult(s, { fixtureId: f.id, outcome: winA });
    if (!r.ok) throw new Error(`apply: ${r.error.code}`);
    return r.value;
  }, state);
}

const slot = (group: string, position: number, seed = 1): Slot => ({
  id: `slot:grp:${group}:${position}` as EntryId,
  seed,
  source: { stageId: stage, groupId: group, position },
});
const source = (groupId: string, position: number) => ({ stageId: 'grp', groupId, position });

describe('roundRobinGroups.advancement.accepts', () => {
  it('accepts exactly qualifiersPerGroup as the advance count', () => {
    const config = { groupCount: 2, qualifiersPerGroup: 2, rules: ittf(1) };
    expect(advancement.accepts?.(config, 2)).toBe(true);
    expect(advancement.accepts?.(config, 1)).toBe(false);
    expect(advancement.accepts?.(config, 3)).toBe(false);
  });
});

describe('roundRobinGroups.advancement.slots', () => {
  it('is position-major: all group winners in group order, then all runners-up', () => {
    expect(advancement.slots(init(12, 3), 2)).toEqual([
      { id: 'slot:grp:g1:1', seed: 1, separationKey: 'g1', source: source('g1', 1) },
      { id: 'slot:grp:g2:1', seed: 2, separationKey: 'g2', source: source('g2', 1) },
      { id: 'slot:grp:g3:1', seed: 3, separationKey: 'g3', source: source('g3', 1) },
      { id: 'slot:grp:g1:2', seed: 4, separationKey: 'g1', source: source('g1', 2) },
      { id: 'slot:grp:g2:2', seed: 5, separationKey: 'g2', source: source('g2', 2) },
      { id: 'slot:grp:g3:2', seed: 6, separationKey: 'g3', source: source('g3', 2) },
    ]);
  });

  it('depends only on the structure, not on results', () => {
    const state = init(12, 3);
    expect(advancement.slots(playGroup(state, 'g2'), 2)).toEqual(advancement.slots(state, 2));
  });

  it('skips positions a smaller group does not have', () => {
    // 7 entries in 2 groups (snake): g1 = e1 e4 e5, g2 = e2 e3 e6 e7.
    expect(advancement.slots(init(7, 2), 4).map((s) => s.id)).toEqual([
      'slot:grp:g1:1',
      'slot:grp:g2:1',
      'slot:grp:g1:2',
      'slot:grp:g2:2',
      'slot:grp:g1:3',
      'slot:grp:g2:3',
      'slot:grp:g2:4',
    ]);
  });
});

describe('roundRobinGroups.advancement.resolve', () => {
  it('is null while the group is incomplete', () => {
    const state = init(12, 3);
    expect(advancement.resolve(state, slot('g1', 1))).toBeNull();
    expect(advancement.resolve(playGroup(state, 'g1', 1), slot('g1', 1))).toBeNull();
  });

  it('gives the entry at that group position once the group is complete', () => {
    // g1 = e1, e6, e7, e12 (snake); the better position wins every match.
    const state = playGroup(init(12, 3), 'g1');
    expect([1, 2, 3, 4].map((p) => advancement.resolve(state, slot('g1', p)))).toEqual([
      'e1',
      'e6',
      'e7',
      'e12',
    ]);
    expect(advancement.resolve(state, slot('g2', 1))).toBeNull();
  });

  it('is null for a slot of another stage, an unknown or missing group or a missing position', () => {
    const state = playGroup(init(12, 3), 'g1');
    const foreign: Slot = {
      ...slot('g1', 1),
      source: { ...source('g1', 1), stageId: 'other' as StageId },
    };
    expect(advancement.resolve(state, foreign)).toBeNull();
    expect(advancement.resolve(state, slot('g9', 1))).toBeNull();
    expect(advancement.resolve(state, slot('g1', 5))).toBeNull();
    expect(advancement.resolve(state, slot('g1', 0))).toBeNull();
    const noGroup: Slot = { ...slot('g1', 1), source: { stageId: stage, position: 1 } };
    expect(advancement.resolve(state, noGroup)).toBeNull();
  });
});
