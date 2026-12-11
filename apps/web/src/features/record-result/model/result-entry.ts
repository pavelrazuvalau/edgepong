import type { Side } from '@edgepong/domain';
import {
  validateResult,
  type GameScore,
  type MatchOutcome,
  type MatchRules,
  type ResultErrorDetails,
  type ResultProblem,
} from '@edgepong/domain/scoring';

/** One row of the form as typed: A's and B's points, null while empty. */
export type Entry = readonly [a: number | null, b: number | null];

/** A problem the domain found in the game at `row` (`not-decided` is not one: the form then asks for another row). */
export type EntryError = {
  readonly row: number;
  readonly problem: Exclude<ResultProblem, 'not-decided' | 'winner-mismatch'>;
};

export type EntryCheck = {
  /** The rows the form shows: the typed ones, plus an empty one while the match is undecided. */
  readonly rows: readonly Entry[];
  /** Games won so far, counted over the games the domain accepted. */
  readonly total: Readonly<Record<Side, number>>;
  readonly error: EntryError | null;
  /** The result to continue with: every row filled and the domain's `validateResult` accepts it. */
  readonly outcome: (MatchOutcome & { kind: 'played' }) | null;
};

const EMPTY: Entry = [null, null];
const isEmpty = (e: Entry) => e[0] === null && e[1] === null;
const isFilled = (e: Entry): e is readonly [number, number] => e[0] !== null && e[1] !== null;

/** The typed rows without the empty ones at the end (at least one row stays). */
function trimmed(entries: readonly Entry[]): Entry[] {
  const rows = [...entries];
  while (rows.length > 1 && isEmpty(rows[rows.length - 1] ?? EMPTY)) rows.pop();
  return rows.length === 0 ? [EMPTY] : rows;
}

/**
 * The domain's problem as a row's error. `not-decided` is none: the form adds a row for the next game instead;
 * `winner-mismatch` only comes from `validateOutcome`, never from `validateResult`.
 */
function entryError(problem: ResultErrorDetails | null): EntryError | null {
  if (problem === null) return null;
  const { game, problem: kind } = problem;
  return kind === 'not-decided' || kind === 'winner-mismatch' ? null : { row: game, problem: kind };
}

/**
 * Checks the typed rows with the domain (spec §7.4 step 4, MT-2): the filled rows up to the first unfinished one go
 * to `validateResult`, whose first problem is reported for its row. While all rows are filled, accepted and the match
 * is undecided, an empty row is added for the next game; the form never judges a score itself.
 */
export function checkEntries(rules: MatchRules, entries: readonly Entry[]): EntryCheck {
  const rows = trimmed(entries);
  const firstOpen = rows.findIndex((e) => !isFilled(e));
  const games: GameScore[] = rows
    .slice(0, firstOpen === -1 ? rows.length : firstOpen)
    .filter(isFilled);
  const checked = validateResult(rules, games);
  const problem = checked.ok ? null : checked.error.details;
  const error = entryError(problem);
  const accepted = games.slice(0, error === null ? games.length : error.row);
  const total = { A: 0, B: 0 };
  for (const [a, b] of accepted) total[a > b ? 'A' : 'B'] += 1;
  const allFilled = firstOpen === -1;
  const undecided = problem?.problem === 'not-decided';
  return {
    rows: allFilled && undecided ? [...rows, EMPTY] : rows,
    total,
    error,
    outcome:
      allFilled && checked.ok ? { kind: 'played', winner: checked.value.winner, games } : null,
  };
}

/** `entries` with one value changed; typing into the empty row the form added extends them. */
export function withValue(
  entries: readonly Entry[],
  row: number,
  side: Side,
  value: number | null,
): Entry[] {
  const next = [...entries];
  while (next.length <= row) next.push(EMPTY);
  const [a, b] = next[row] ?? EMPTY;
  next[row] = side === 'A' ? [value, b] : [a, value];
  return next;
}
