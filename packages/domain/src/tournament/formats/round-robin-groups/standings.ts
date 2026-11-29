import { shuffle, type RandomSource } from '../../../shared/random.js';
import type { Standing, TiebreakCriterion } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { compareRatio } from './ratio.js';
import type { MatchTally } from './tally.js';

export interface GroupMatch {
  a: EntryId;
  b: EntryId;
  t: MatchTally;
}

type Line = Omit<Standing, 'entryId' | 'rank' | 'groupId' | 'decidedBy'>;
type Compare = (x: Line, y: Line) => number;
type Decided = Map<EntryId, TiebreakCriterion>;

const EMPTY: Line = {
  played: 0,
  won: 0,
  lost: 0,
  matchPoints: 0,
  gamesWon: 0,
  gamesLost: 0,
  pointsWon: 0,
  pointsLost: 0,
};

function addMatch(line: Line, m: GroupMatch, side: 'A' | 'B'): Line {
  const opp = side === 'A' ? 'B' : 'A';
  const won = m.t.winner === side;
  return {
    played: line.played + 1,
    won: line.won + (won ? 1 : 0),
    lost: line.lost + (won ? 0 : 1),
    matchPoints: line.matchPoints + m.t.matchPoints[side],
    gamesWon: line.gamesWon + m.t.games[side],
    gamesLost: line.gamesLost + m.t.games[opp],
    pointsWon: line.pointsWon + m.t.points[side],
    pointsLost: line.pointsLost + m.t.points[opp],
  };
}

function linesOf(entries: readonly EntryId[], matches: readonly GroupMatch[]): Map<EntryId, Line> {
  const lines = new Map(entries.map((e) => [e, EMPTY]));
  for (const m of matches) {
    lines.set(m.a, addMatch(lines.get(m.a) ?? EMPTY, m, 'A'));
    lines.set(m.b, addMatch(lines.get(m.b) ?? EMPTY, m, 'B'));
  }
  return lines;
}

const byMatchPoints: Compare = (x, y) => x.matchPoints - y.matchPoints;

/** Reg 3.7.5.2: among the tied entries, successively match points, games, points. */
const TIE_STEPS: readonly (readonly [TiebreakCriterion, Compare])[] = [
  ['headToHead', byMatchPoints],
  [
    'gameRatio',
    (x, y) =>
      compareRatio({ won: x.gamesWon, lost: x.gamesLost }, { won: y.gamesWon, lost: y.gamesLost }),
  ],
  [
    'pointRatio',
    (x, y) =>
      compareRatio(
        { won: x.pointsWon, lost: x.pointsLost },
        { won: y.pointsWon, lost: y.pointsLost },
      ),
  ],
];

/** Best first; entries equal under `compare` stay together in their input order. */
function partition(
  set: readonly EntryId[],
  lines: Map<EntryId, Line>,
  compare: Compare,
): EntryId[][] {
  const line = (e: EntryId): Line => lines.get(e) ?? EMPTY;
  const sorted = [...set].sort((x, y) => compare(line(y), line(x)));
  const parts: EntryId[][] = [];
  for (const e of sorted) {
    const last = parts.at(-1);
    const head = last?.[0];
    if (last !== undefined && head !== undefined && compare(line(head), line(e)) === 0)
      last.push(e);
    else parts.push([e]);
  }
  return parts;
}

interface Ctx {
  matches: readonly GroupMatch[];
  random: RandomSource;
  decided: Decided;
}

/**
 * Orders a tied set using only the matches among its members (Reg 3.7.5.2). When a step splits
 * the set, every still-tied subset restarts from match points among only its own members
 * (Reg 3.7.5.3); what no step separates is drawn by lot (Reg 3.7.5.4).
 */
function resolveTie(set: readonly EntryId[], ctx: Ctx): EntryId[] {
  const members = new Set(set);
  const mutual = ctx.matches.filter((m) => members.has(m.a) && members.has(m.b));
  const lines = linesOf(set, mutual);
  for (const [criterion, compare] of TIE_STEPS) {
    const parts = partition(set, lines, compare);
    if (parts.length > 1) return parts.flatMap((part) => settle(part, criterion, ctx));
  }
  return settleBy(shuffle(set, ctx.random), 'lot', ctx);
}

function settleBy(order: EntryId[], criterion: TiebreakCriterion, ctx: Ctx): EntryId[] {
  for (const e of order) ctx.decided.set(e, criterion);
  return order;
}

const settle = (part: EntryId[], criterion: TiebreakCriterion, ctx: Ctx): EntryId[] =>
  part.length === 1 ? settleBy(part, criterion, ctx) : resolveTie(part, ctx);

/**
 * Group standings per ITTF Reg 3.7.5.1–3.7.5.4 (TR-5, TR-10). Stats cover every match given;
 * matches not played yet are simply absent. `random` is consumed only by lots.
 */
export function rankGroup(
  entries: readonly EntryId[],
  tallies: readonly GroupMatch[],
  random: RandomSource,
): Standing[] {
  const overall = linesOf(entries, tallies);
  const ctx: Ctx = { matches: tallies, random, decided: new Map() };
  const order = partition(entries, overall, byMatchPoints).flatMap((part) =>
    settle(part, 'matchPoints', ctx),
  );
  return order.map((entryId, i) => ({
    entryId,
    rank: i + 1,
    ...(overall.get(entryId) ?? EMPTY),
    decidedBy: entries.length === 1 ? null : (ctx.decided.get(entryId) ?? null),
  }));
}
