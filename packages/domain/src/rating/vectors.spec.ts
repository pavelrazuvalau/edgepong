/**
 * Rating vector runner (spec §4.4).
 *
 * Each `__vectors__/*.json` file is an array of
 * `{ name, params, start, matches, expect: { entries, standings } }` where `start` and
 * `expect.standings` are plain objects keyed by player id. Ids are plain strings in the JSON and are
 * cast to the branded types here only.
 */
import { describe, expect, it } from 'vitest';
import type { MatchId, PlayerId } from '../shared/ids.js';
import type { PlayerRating, RatedMatch, RatingEntry, StartingRating } from './calculator.js';
import { eloCalculator } from './elo/elo.calculator.js';
import type { EloParams } from './elo/params.js';
import leagueSeason from './__vectors__/league-season.json' with { type: 'json' };
import provisional from './__vectors__/provisional.json' with { type: 'json' };

interface VectorMatch {
  readonly matchId: string;
  readonly playedAt: number;
  readonly a: string;
  readonly b: string;
  readonly winner: 'A' | 'B';
}

interface VectorEntry {
  readonly matchId: string;
  readonly playerId: string;
  readonly before: number;
  readonly after: number;
  readonly delta: number;
  readonly k: number;
}

interface Vector {
  readonly name: string;
  readonly params: EloParams;
  readonly start: Readonly<Record<string, PlayerRating>>;
  readonly matches: readonly VectorMatch[];
  readonly expect: {
    readonly entries: readonly VectorEntry[];
    readonly standings: Readonly<Record<string, PlayerRating>>;
  };
}

const files: Readonly<Record<string, readonly Vector[]>> = {
  'league-season': leagueSeason as unknown as readonly Vector[],
  provisional: provisional as unknown as readonly Vector[],
};

const toMatch = (v: VectorMatch): RatedMatch => ({
  matchId: v.matchId as MatchId,
  playedAt: v.playedAt,
  a: v.a as PlayerId,
  b: v.b as PlayerId,
  winner: v.winner,
});
const toEntry = (v: VectorEntry): RatingEntry => ({
  ...v,
  matchId: v.matchId as MatchId,
  playerId: v.playerId as PlayerId,
});
const toList = (o: Readonly<Record<string, PlayerRating>>): StartingRating[] =>
  Object.entries(o)
    .map(([id, r]) => ({ playerId: id as PlayerId, ...r }))
    .sort((x, y) => (x.playerId < y.playerId ? -1 : x.playerId > y.playerId ? 1 : 0));

for (const [file, vectors] of Object.entries(files)) {
  describe(`rating vectors: ${file}`, () => {
    for (const vector of vectors) {
      it(vector.name, () => {
        const r = eloCalculator.recompute({
          params: vector.params,
          start: toList(vector.start),
          matches: vector.matches.map(toMatch),
        });
        if (!r.ok) throw new Error(`expected ok, got ${r.error.code}`);
        expect(r.value.entries).toEqual(vector.expect.entries.map(toEntry));
        expect(r.value.standings).toEqual(toList(vector.expect.standings));
      });
    }
  });
}
