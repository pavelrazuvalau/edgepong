import type { MatchId, PlayerId } from '@edgepong/domain';
import { DEFAULT_ELO_PARAMS, eloCalculator, type RatedMatch } from '@edgepong/domain/rating';
import { describe, expect, it } from 'vitest';
import type { LeagueRecord } from '../leagues/league.record.js';
import type { LeagueId } from '../shared/ids.js';
import { StorageError } from '../shared/storage-error.js';
import { paramsHash, project } from './project.js';

const leagueId = '00000000-0001-7000-8000-00000000000a' as LeagueId;
const ann = '00000000-0001-7000-8000-000000000001' as PlayerId;
const bob = '00000000-0002-7000-8000-000000000001' as PlayerId;
const m1 = '00000000-0003-7000-8000-000000000001' as MatchId;
const m2 = '00000000-0003-7000-8000-000000000002' as MatchId;
const league = { id: leagueId, rating: { calculator: 'elo', params: DEFAULT_ELO_PARAMS } } as const;
const matches: RatedMatch[] = [
  { matchId: m2, playedAt: 2000, a: ann, b: bob, winner: 'A' },
  { matchId: m1, playedAt: 1000, a: ann, b: bob, winner: 'A' },
];

describe('paramsHash', () => {
  it('is the canonical JSON of the calculator and its params', () => {
    expect(paramsHash(league.rating)).toBe(
      '{"calculator":"elo","params":{"initialRating":1500,"k":20,"provisionalK":40,"provisionalMatches":10}}',
    );
  });

  it('changes with any param', () => {
    const k21 = { calculator: 'elo', params: { ...DEFAULT_ELO_PARAMS, k: 21 } } as const;
    expect(paramsHash(k21)).not.toBe(paramsHash(league.rating));
  });
});

describe('project', () => {
  it('maps a full recompute to entries, standings and the watermark it reflects', () => {
    const p = project(league, { version: 7, matches });
    // Hand computed: 1500/1500 → ±20 (provisional K 40, E = 0.5); 1520/1480 → E(A) ≈ 0.5573 → ±18.
    expect(p.entries).toEqual([
      {
        id: `${m1}:${ann}`,
        leagueId,
        matchId: m1,
        playerId: ann,
        before: 1500,
        after: 1520,
        delta: 20,
        k: 40,
      },
      {
        id: `${m1}:${bob}`,
        leagueId,
        matchId: m1,
        playerId: bob,
        before: 1500,
        after: 1480,
        delta: -20,
        k: 40,
      },
      {
        id: `${m2}:${ann}`,
        leagueId,
        matchId: m2,
        playerId: ann,
        before: 1520,
        after: 1538,
        delta: 18,
        k: 40,
      },
      {
        id: `${m2}:${bob}`,
        leagueId,
        matchId: m2,
        playerId: bob,
        before: 1480,
        after: 1462,
        delta: -18,
        k: 40,
      },
    ]);
    expect(p.standings).toEqual([
      { id: `${leagueId}:${ann}`, leagueId, playerId: ann, rating: 1538, ratedMatches: 2 },
      { id: `${leagueId}:${bob}`, leagueId, playerId: bob, rating: 1462, ratedMatches: 2 },
    ]);
    expect(p.state).toEqual({
      id: leagueId,
      appliedHistoryVersion: 7,
      calculatorParamsHash: paramsHash(league.rating),
    });
  });

  it('equals the domain recompute', () => {
    const direct = eloCalculator.recompute({ params: DEFAULT_ELO_PARAMS, start: [], matches });
    if (!direct.ok) throw new Error('recompute failed');
    const p = project(league, { version: 1, matches });
    expect(
      p.entries.map(({ matchId, playerId, before, after, delta, k }) => ({
        matchId,
        playerId,
        before,
        after,
        delta,
        k,
      })),
    ).toEqual(direct.value.entries);
    expect(
      p.standings.map(({ playerId, rating, ratedMatches }) => ({ playerId, rating, ratedMatches })),
    ).toEqual(direct.value.standings);
  });

  it('is empty for an empty history', () => {
    expect(project(league, { version: 0, matches: [] })).toMatchObject({
      entries: [],
      standings: [],
      state: { appliedHistoryVersion: 0 },
    });
  });

  it('throws STORAGE_CORRUPTED for params the calculator rejects', () => {
    const bad = {
      ...league,
      rating: { calculator: 'elo', params: { ...DEFAULT_ELO_PARAMS, k: 0 } },
    } as const;
    expect(() => project(bad, { version: 1, matches })).toThrow(
      expect.objectContaining({
        name: 'StorageError',
        code: 'STORAGE_CORRUPTED',
        details: { kind: 'league', id: leagueId, reason: 'RATING_PARAMS_INVALID' },
      }),
    );
  });

  it('throws STORAGE_CORRUPTED for a rated match with one player on both sides', () => {
    const same = [{ matchId: m1, playedAt: 1, a: ann, b: ann, winner: 'A' as const }];
    expect(() => project(league, { version: 1, matches: same })).toThrow(StorageError);
    expect(() => project(league, { version: 1, matches: same })).toThrow(
      expect.objectContaining({ details: { kind: 'match', id: m1, reason: 'SAME_PLAYER' } }),
    );
  });

  it('throws STORAGE_CORRUPTED for an unknown calculator', () => {
    const unknown = { ...league, rating: { calculator: 'glicko' } } as unknown as Pick<
      LeagueRecord,
      'id' | 'rating'
    >;
    expect(() => project(unknown, { version: 1, matches })).toThrow(
      expect.objectContaining({
        details: { kind: 'league', id: leagueId, reason: 'UNKNOWN_STRATEGY' },
      }),
    );
  });
});
