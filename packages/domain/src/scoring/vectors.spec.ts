/**
 * Scoring vector runner (spec §4.6).
 *
 * Each `__vectors__/*.json` file is an array of
 * `{ name, preset, gamesToWin, events, expect | expectError }`.
 * Rules are built from the preset registry; `expect` is a partial `MatchState` compared with
 * `toMatchObject`, `expectError` is `{ code, atIndex }`.
 *
 * Point-run shorthand: an item of `events` may be `{ "points": "AABAB…" }`; the runner expands it
 * into one `{ type: 'point.won', side }` per character (each character must be `A` or `B`).
 * `expectError.atIndex` refers to the EXPANDED event array.
 */
import { describe, expect, it } from 'vitest';
import type { Side } from '../shared/side.js';
import type { ScoreEvent } from './events.js';
import { foldMatch } from './fold.js';
import type { MatchState } from './state.js';
import { scoringPresets, type GamesToWin } from './rules.js';
import bo3Deciding from './__vectors__/bo3-deciding.json' with { type: 'json' };
import bo5Straight from './__vectors__/bo5-straight.json' with { type: 'json' };
import deuce from './__vectors__/deuce.json' with { type: 'json' };
import serverCorrected from './__vectors__/server-corrected.json' with { type: 'json' };
import serveOrder from './__vectors__/serve-order.json' with { type: 'json' };
import legacy21 from './__vectors__/legacy-21.json' with { type: 'json' };
import ends from './__vectors__/ends.json' with { type: 'json' };
import undo from './__vectors__/undo.json' with { type: 'json' };
import timeouts from './__vectors__/timeouts.json' with { type: 'json' };
import expedite from './__vectors__/expedite.json' with { type: 'json' };
import cards from './__vectors__/cards.json' with { type: 'json' };
import abandon from './__vectors__/abandon.json' with { type: 'json' };
import correction from './__vectors__/correction.json' with { type: 'json' };
import rejectionsBasic from './__vectors__/rejections-basic.json' with { type: 'json' };
import ittfHmo from './__vectors__/ittf-hmo.json' with { type: 'json' };

/** Every key of the public `MatchState`; a FoldState-only key leaking out fails the comparison. */
const MATCH_STATE_KEYS: readonly (keyof MatchState)[] = [
  'rules',
  'status',
  'games',
  'current',
  'gamesWon',
  'server',
  'receiver',
  'leftEnd',
  'gamePoint',
  'matchPoint',
  'isDecidingGame',
  'timeoutsUsed',
  'cards',
  'suspendedBy',
  'expedite',
  'winner',
  'outcome',
];

type VectorEvent = ScoreEvent | { readonly points: string };

interface Vector {
  readonly name: string;
  /** Quoted official text the expectation is derived from (ignored by the runner). */
  readonly source?: string;
  readonly preset: string;
  readonly gamesToWin: GamesToWin;
  readonly events: readonly VectorEvent[];
  readonly expect?: Readonly<Record<string, unknown>>;
  readonly expectError?: { readonly code: string; readonly atIndex: number };
}

const files: Readonly<Record<string, readonly Vector[]>> = {
  'bo3-deciding': bo3Deciding as unknown as readonly Vector[],
  'bo5-straight': bo5Straight as unknown as readonly Vector[],
  ends: ends as unknown as readonly Vector[],
  'serve-order': serveOrder as unknown as readonly Vector[],
  'server-corrected': serverCorrected as unknown as readonly Vector[],
  deuce: deuce as unknown as readonly Vector[],
  'legacy-21': legacy21 as unknown as readonly Vector[],
  'rejections-basic': rejectionsBasic as unknown as readonly Vector[],
  undo: undo as unknown as readonly Vector[],
  timeouts: timeouts as unknown as readonly Vector[],
  expedite: expedite as unknown as readonly Vector[],
  cards: cards as unknown as readonly Vector[],
  abandon: abandon as unknown as readonly Vector[],
  correction: correction as unknown as readonly Vector[],
  'ittf-hmo': ittfHmo as unknown as readonly Vector[],
};

const isSide = (c: string): c is Side => c === 'A' || c === 'B';

function expand(events: readonly VectorEvent[]): ScoreEvent[] {
  return events.flatMap((item): ScoreEvent[] => {
    if (!('points' in item)) return [item];
    return [...item.points].map((side) => {
      if (!isSide(side)) throw new Error(`Bad side in point run: ${side}`);
      return { type: 'point.won', side };
    });
  });
}

function rulesOf(v: Vector) {
  const preset = scoringPresets.get(v.preset);
  if (!preset.ok) throw new Error(`Unknown preset: ${v.preset}`);
  return preset.value.rules(v.gamesToWin);
}

for (const [file, vectors] of Object.entries(files)) {
  describe(file, () => {
    for (const v of vectors) {
      it(v.name, () => {
        if ((v.expect === undefined) === (v.expectError === undefined)) {
          throw new Error(`Vector needs exactly one of expect / expectError: ${v.name}`);
        }
        const result = foldMatch(rulesOf(v), expand(v.events));
        if (v.expectError !== undefined) {
          expect(result.ok).toBe(false);
          expect(!result.ok && { code: result.error.code, atIndex: result.error.atIndex }).toEqual(
            v.expectError,
          );
        } else {
          expect(result.ok).toBe(true);
          expect(result.ok && result.value).toMatchObject(v.expect ?? {});
          const value: object = result.ok ? result.value : {};
          expect(Object.keys(value).sort()).toEqual([...MATCH_STATE_KEYS].sort());
        }
      });
    }
  });
}
