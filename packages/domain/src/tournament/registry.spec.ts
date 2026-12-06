import { describe, expect, it } from 'vitest';
import { err, ok } from '../shared/result.js';
import { domainError } from '../shared/domain-error.js';
import type { AnyTournamentFormat } from './format.js';
import { roundRobinGroups } from './formats/round-robin-groups/format.js';
import { singleElimination } from './formats/single-elimination/format.js';
import { createFormatRegistry, tournamentFormats } from './registry.js';

const stub: AnyTournamentFormat = {
  id: 'stub',
  validateConfig: () => err(domainError('CONFIG_INVALID', { field: 'config' })),
  matchRules: () => ({
    gamesToWin: 2,
    pointsPerGame: 11,
    winBy: 2,
    servesPerTurn: 2,
    deuceServesPerTurn: 1,
    swapEndsInDecider: true,
  }),
  initialize: () => ok({}),
  fixtures: () => [],
  pendingFixtures: () => [],
  applyResult: (s) => ok(s),
  standings: () => [],
  isComplete: () => true,
};

describe('createFormatRegistry', () => {
  it('finds a registered format and lists ids', () => {
    const r = createFormatRegistry([stub]);
    expect(r.ids()).toEqual(['stub']);
    expect(r.get('stub')).toEqual({ ok: true, value: stub });
  });

  it('returns UNKNOWN_STRATEGY for an unknown id', () => {
    expect(createFormatRegistry([stub]).get('nope')).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_STRATEGY', details: { id: 'nope' } },
    });
  });

  it('throws on a duplicate id (programming error)', () => {
    expect(() => createFormatRegistry([stub, stub])).toThrow('Duplicate registry id: stub');
  });
});

describe('tournamentFormats', () => {
  it('holds the built-in formats by id', () => {
    expect(tournamentFormats.ids()).toEqual(['round-robin-groups', 'single-elimination']);
    expect(tournamentFormats.get('round-robin-groups')).toEqual({
      ok: true,
      value: roundRobinGroups,
    });
    expect(tournamentFormats.get('single-elimination')).toEqual({
      ok: true,
      value: singleElimination,
    });
  });
});
