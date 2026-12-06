/**
 * Automatic event disqualification (TR-12, ITTF Reg 3.5.2.9 / 3.5.2.11; spec 2026-12-06).
 *
 * `__vectors__/disqualifications.json` is an array of
 * `{ name, entries, seed, withdrawn?, results, expect }` over one round-robin group of `entries`
 * seeded in list order, Bo1 at 11 points, as a single-stage tournament (`projectTournament`).
 * Each result is `{ a, b, outcome, at }`: the outcome seen from `a` (the runner mirrors it when the
 * fixture lists `b` first) and the time the match reached it; results are given in list order.
 * `withdrawn` is `ProjectionInput.withdrawn` as is. `expect`: `derived` — every fixture marked
 * `derived: true` as `[winner, loser]` (each a walkover; any order); `pending` — the pending
 * fixtures as entry pairs (any order); `complete`; `standings` — the stage's rows in order
 * (`toMatchObject`, same length); `finalStandings` (optional, same check). Every vector is
 * projected twice and both runs must be identical.
 */
import { describe, expect, it } from 'vitest';
import type { GameScore, MatchOutcome, MatchRules } from '../../scoring/index.js';
import { err, ok } from '../../shared/result.js';
import { other } from '../../shared/side.js';
import type { Fixture } from '../format.js';
import type { EntryId, FixtureId, StageId } from '../ids.js';
import type { TournamentPlan } from './plan.js';
import { simulateCorrection } from '../simulate-correction.js';
import {
  combineWithdrawals,
  eventDisqualifications,
  untilSettled,
  type GivenResult,
} from './disqualifications.js';
import { initializeRuns, projectTournament, type TournamentProjection } from './project.js';
import { applyToRuns } from './apply.js';
import type { StageRun } from './advancement.js';
import { validatePlan } from './plan.js';
import type { Withdrawal } from './withdrawals.js';
import vectors from '../__vectors__/disqualifications.json' with { type: 'json' };

type Rows = readonly Readonly<Record<string, unknown>>[];

interface DqVector {
  readonly name: string;
  readonly entries: readonly string[];
  readonly seed: string;
  readonly withdrawn?: readonly Withdrawal[];
  readonly results: readonly {
    readonly a: string;
    readonly b: string;
    readonly outcome: MatchOutcome;
    readonly at: number;
  }[];
  readonly expect: {
    readonly derived: readonly (readonly [string, string])[];
    readonly pending: readonly (readonly [string, string])[];
    readonly complete: boolean;
    readonly standings: Rows;
    readonly finalStandings?: Rows;
  };
}

const bo1: MatchRules = {
  gamesToWin: 1,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};

const group: TournamentPlan = {
  stages: [
    {
      stageId: 'grp' as StageId,
      formatId: 'round-robin-groups',
      config: { groupCount: 1, qualifiersPerGroup: 1, rules: bo1 },
    },
  ],
};

function mirror(outcome: MatchOutcome): MatchOutcome {
  if (outcome.kind === 'walkover') return { ...outcome, winner: other(outcome.winner) };
  const games = outcome.games.map(([a, b]): GameScore => [b, a]);
  return { ...outcome, winner: other(outcome.winner), games };
}

const pairKey = (x: string | null, y: string | null): string => [x, y].sort().join('-');

function runVector(v: DqVector): TournamentProjection {
  const entries = v.entries.map((id, i) => ({ entryId: id as EntryId, seed: i + 1 }));
  const draw = { plan: group, entries, seed: v.seed };
  const skeleton = projectTournament({ ...draw, results: [] });
  if (!skeleton.ok) throw new Error(`skeleton: ${skeleton.error.code}`);
  const byPair = new Map(
    skeleton.value.stages.flatMap((s) => s.fixtures).map((f) => [pairKey(f.a, f.b), f]),
  );
  const results = v.results.map((r) => {
    const f = byPair.get(pairKey(r.a, r.b));
    if (f === undefined) throw new Error(`no fixture ${r.a}-${r.b}`);
    const outcome = f.a === r.a ? r.outcome : mirror(r.outcome);
    return { fixtureId: f.id, outcome, at: r.at };
  });
  const res = projectTournament({
    ...draw,
    results,
    ...(v.withdrawn === undefined ? {} : { withdrawn: v.withdrawn }),
  });
  if (!res.ok) throw new Error(`project: ${res.error.code} ${JSON.stringify(res.error.details)}`);
  return res.value;
}

const winnerLoser = (f: Fixture): string =>
  f.outcome?.winner === 'A' ? `${f.a}>${f.b}` : `${f.b}>${f.a}`;

describe('disqualifications vectors (TR-12)', () => {
  for (const v of vectors as unknown as readonly DqVector[]) {
    it(v.name, () => {
      const p = runVector(v);
      expect(runVector(v)).toEqual(p);
      const fixtures = p.stages.flatMap((s) => s.fixtures);
      const derived = fixtures.filter((f) => f.derived === true);
      for (const f of derived) expect(f.outcome?.kind, f.id).toBe('walkover');
      expect(derived.map(winnerLoser).sort()).toEqual(
        v.expect.derived.map(([w, l]) => `${w}>${l}`).sort(),
      );
      expect(p.stages.flatMap((s) => s.pending.map((f) => pairKey(f.a, f.b))).sort()).toEqual(
        v.expect.pending.map(([x, y]) => pairKey(x, y)).sort(),
      );
      expect(p.complete).toBe(v.expect.complete);
      const standings = p.stages[0]?.standings ?? [];
      expect(standings).toHaveLength(v.expect.standings.length);
      expect(standings).toMatchObject(v.expect.standings);
      if (v.expect.finalStandings !== undefined) {
        expect(p.finalStandings).toHaveLength(v.expect.finalStandings.length);
        expect(p.finalStandings).toMatchObject(v.expect.finalStandings);
      }
    });
  }
});

const p4 = ['p0', 'p1', 'p2', 'p3'].map((id, i) => ({ entryId: id as EntryId, seed: i + 1 }));
const draw4 = { plan: group, entries: p4, seed: 's' };
const out = (entryId: string, at: number): Withdrawal => ({ entryId: entryId as EntryId, at });
const dqWin: MatchOutcome = { kind: 'disqualified', winner: 'A', games: [[5, 3]] };
const playedWin: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 7]] };

function projected(input: Parameters<typeof projectTournament>[0]): TournamentProjection {
  const res = projectTournament(input);
  if (!res.ok) throw new Error(`project: ${res.error.code} ${JSON.stringify(res.error.details)}`);
  return res.value;
}

/** The result of `winner` over `loser` (outcome seen from the winner) on their fixture in `p`. */
function beat(
  p: TournamentProjection,
  winner: string,
  loser: string,
  outcome: MatchOutcome,
  at: number,
): GivenResult {
  const f = p.stages
    .flatMap((s) => s.fixtures)
    .find((x) => pairKey(x.a, x.b) === pairKey(winner, loser) && x.status !== 'waiting');
  if (f === undefined) throw new Error(`no fixture ${winner}-${loser}`);
  return { fixtureId: f.id, outcome: f.a === winner ? outcome : mirror(outcome), at };
}

const skeleton4 = projected({ ...draw4, results: [] });
const win4 = (winner: string, loser: string, outcome: MatchOutcome, at: number) =>
  beat(skeleton4, winner, loser, outcome, at);

/** The group of 4 with `results` applied, as runs. */
function runs4(results: readonly GivenResult[]): StageRun[] {
  const stages = validatePlan(group);
  if (!stages.ok) throw new Error('plan');
  const init = initializeRuns(stages.value, p4, 's');
  if (!init.ok) throw new Error('init');
  return results.reduce((runs, r) => {
    const next = applyToRuns(runs, r);
    if (!next.ok) throw new Error(`apply: ${next.error.code}`);
    return next.value;
  }, init.value);
}

describe('eventDisqualifications', () => {
  it('lists nobody without two disqualification losses of one entry', () => {
    const results = [
      win4('p0', 'p3', dqWin, 100),
      win4('p1', 'p2', dqWin, 200),
      win4('p1', 'p3', playedWin, 300),
    ];
    expect(eventDisqualifications(runs4(results), results)).toEqual([]);
    expect(eventDisqualifications(runs4([]), [])).toEqual([]);
  });

  it('puts the entry out at the second disqualification in time order, not in play order', () => {
    const results = [win4('p1', 'p3', dqWin, 300), win4('p0', 'p3', dqWin, 100)];
    expect(eventDisqualifications(runs4(results), results)).toEqual([out('p3', 300)]);
  });

  it('takes the second of three disqualifications in time order', () => {
    const results = [
      win4('p0', 'p3', dqWin, 500),
      win4('p1', 'p3', dqWin, 300),
      win4('p2', 'p3', dqWin, 100),
    ];
    expect(eventDisqualifications(runs4(results), results)).toEqual([out('p3', 300)]);
  });

  it('finds the loser on the side opposite the winner, whichever side that is', () => {
    // p0 (seed 1) is side A of its fixtures: these two are won by side B.
    const results = [win4('p3', 'p0', dqWin, 10), win4('p2', 'p0', dqWin, 20)];
    expect(results.map((r) => r.outcome.winner)).toEqual(['B', 'B']);
    expect(eventDisqualifications(runs4(results), results)).toEqual([out('p0', 20)]);
  });

  it('ignores a result whose fixture the runs do not know', () => {
    const stray: GivenResult = { fixtureId: 'nope-r1-m1' as FixtureId, outcome: dqWin, at: 1 };
    expect(eventDisqualifications(runs4([]), [stray, stray])).toEqual([]);
  });
});

describe('combineWithdrawals', () => {
  it('keeps the earlier time when an entry withdrew and was disqualified', () => {
    expect(combineWithdrawals([out('p3', 500)], [out('p3', 300)])).toEqual([out('p3', 300)]);
    expect(combineWithdrawals([out('p3', 200)], [out('p3', 300)])).toEqual([out('p3', 200)]);
  });

  it("keeps the latest of an entry's repeated manual withdrawals before comparing", () => {
    expect(combineWithdrawals([out('p3', 100), out('p3', 400)], [out('p3', 300)])).toEqual([
      out('p3', 300),
    ]);
    expect(combineWithdrawals([out('p3', 400), out('p3', 100)], [])).toEqual([out('p3', 400)]);
  });

  it('lists every entry once, manual ones first', () => {
    expect(combineWithdrawals([out('p2', 400)], [out('p3', 300)])).toEqual([
      out('p2', 400),
      out('p3', 300),
    ]);
  });
});

describe('untilSettled', () => {
  it('stops at the first pass that finds what it knew; one pass when nothing is found', () => {
    const calls: (readonly Withdrawal[])[] = [];
    const found = [out('p3', 300)];
    const settled = untilSettled((known) => {
      calls.push(known);
      return ok({ found });
    }, 5);
    expect(settled).toEqual(ok({ found }));
    expect(calls).toEqual([[], found]);
    expect(untilSettled(() => ok({ found: [] }), 5)).toEqual(ok({ found: [] }));
  });

  it('drops a known entry the settled pass does not find, and reports one it finds fresh', () => {
    // A pass that finds p3 only while p3 is not known: the grow phase keeps p3, the shrink phase
    // drops it and runs again; that pass finds p3 fresh (out from its result), so it is reported.
    const calls: (readonly Withdrawal[])[] = [];
    const settled = untilSettled((known) => {
      calls.push(known);
      return ok({ found: known.length === 0 ? [out('p3', 5)] : [] });
    }, 5);
    expect(settled).toEqual(ok({ found: [out('p3', 5)] }));
    expect(calls).toEqual([[], [out('p3', 5)], []]);
  });

  it('settles on the pass that finds every entry it knew (CR-3)', () => {
    // Knowing nobody, b and x are found; knowing x, only x is: b was found by the first pass alone.
    const calls: (readonly Withdrawal[])[] = [];
    const settled = untilSettled((known) => {
      calls.push(known);
      return ok({ found: known.length === 0 ? [out('x', 20), out('b', 60)] : [out('x', 20)] });
    }, 9);
    expect(settled).toEqual(ok({ found: [out('x', 20)] }));
    expect(calls).toEqual([[], [out('x', 20), out('b', 60)], [out('x', 20)]]);
  });

  it('keeps the known out time of an entry the settled pass also finds', () => {
    const settled = untilSettled(
      (known) => ok({ found: known.length === 0 ? [out('x', 20)] : [out('x', 30)] }),
      9,
    );
    expect(settled).toEqual(ok({ found: [out('x', 20)] }));
  });

  it('ends on an error in the shrink phase', () => {
    let n = 0;
    const failed = untilSettled((known) => {
      n += 1;
      if (n === 3) return err('boom');
      return ok({ found: known.length === 0 ? [out('x', 20), out('b', 60)] : [out('x', 20)] });
    }, 9);
    expect(failed).toEqual(err('boom'));
    expect(n).toBe(3);
  });

  it('keeps the earlier out time of an entry across passes', () => {
    const times = [9, 4, 7];
    const calls: (readonly Withdrawal[])[] = [];
    const settled = untilSettled((known) => {
      calls.push(known);
      return ok({ found: [out('p3', times[calls.length - 1] ?? 7)] });
    }, 10);
    expect(settled).toEqual(ok({ found: [out('p3', 4)] }));
    expect(calls).toEqual([[], [out('p3', 9)], [out('p3', 4)]]);
  });

  it('throws naming the invariant if the bound is passed (unreachable with a monotone known)', () => {
    let n = 0;
    const endless = () => {
      n += 1;
      return ok({ found: [out(`e${n}`, n)] });
    };
    expect(() => untilSettled(endless, 3)).toThrow(/untilSettled: not settled after 3 passes/);
  });

  it('ends on an error', () => {
    let n = 0;
    const failed = untilSettled((known) => {
      n += 1;
      return known.length === 0 ? ok({ found: [out('p3', 1)] }) : err('boom');
    }, 5);
    expect(failed).toEqual(err('boom'));
    expect(n).toBe(2);
  });
});

describe('event disqualification in the projection', () => {
  it('sets the flag only for an event-disqualified entry, never for a withdrawal alone', () => {
    const results = [win4('p0', 'p3', dqWin, 100), win4('p1', 'p3', dqWin, 200)];
    const p = projected({ ...draw4, results, withdrawn: [out('p1', 50)] });
    const flags = Object.fromEntries(
      (p.stages[0]?.standings ?? []).map((s) => [s.entryId, s.disqualified]),
    );
    expect(flags).toEqual({ p0: false, p1: false, p2: false, p3: true });
    expect(p.finalStandings.find((s) => s.entryId === 'p3')?.disqualified).toBe(true);
  });

  it('leaves a fixture with a live match pending after the second disqualification', () => {
    const results = [win4('p0', 'p3', dqWin, 100), win4('p1', 'p3', dqWin, 200)];
    const live = win4('p2', 'p3', playedWin, 0).fixtureId;
    const p = projected({ ...draw4, results, occupied: [live] });
    const f = p.stages[0]?.fixtures.find((x) => x.id === live);
    expect(f).toMatchObject({ status: 'ready' });
    expect(f).not.toHaveProperty('derived');
  });

  it("keeps a result given after the second disqualification (it stands, Reg 3.5.2.9 'from')", () => {
    const late = win4('p3', 'p2', playedWin, 900);
    const results = [win4('p0', 'p3', dqWin, 100), win4('p1', 'p3', dqWin, 200), late];
    const p = projected({ ...draw4, results });
    const f = p.stages[0]?.fixtures.find((x) => x.id === late.fixtureId);
    expect(f).toMatchObject({ status: 'done', outcome: late.outcome });
    expect(f).not.toHaveProperty('derived');
  });

  it('passes the error of a given result through', () => {
    const r = win4('p0', 'p3', dqWin, 100);
    expect(projectTournament({ ...draw4, results: [r, r] })).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_RESULT', details: { fixtureId: r.fixtureId } },
    });
  });

  it('counts a disqualification in a later stage: a semi-final loser disqualified twice gives up the third-place match', () => {
    // 8 entries, 2 groups of 4 (g1 e1 e4 e5 e8, g2 e2 e3 e6 e7), top 2 → semi-finals and a third-place match.
    const plan: TournamentPlan = {
      stages: [
        {
          stageId: 'grp' as StageId,
          formatId: 'round-robin-groups',
          config: { groupCount: 2, qualifiersPerGroup: 2, rules: bo1 },
          advance: { kind: 'top-per-group', count: 2 },
        },
        {
          stageId: 'ko' as StageId,
          formatId: 'single-elimination',
          config: { thirdPlace: true, rules: bo1 },
        },
      ],
    };
    const entries = Array.from({ length: 8 }, (_, i) => ({
      entryId: `e${i + 1}` as EntryId,
      seed: i + 1,
    }));
    const input = { plan, entries, seed: 's' };
    const groups = projected({ ...input, results: [] });
    // g1: e4 beats everyone (e1 by disqualification); e1 beats e5 and e8, e5 beats e8 → e4, e1 (head-to-head over e5).
    // g2: e2 beats everyone, e3 beats e6 and e7, e6 beats e7 → e2, e3.
    const groupResults = [
      beat(groups, 'e4', 'e1', dqWin, 100),
      beat(groups, 'e4', 'e5', playedWin, 101),
      beat(groups, 'e4', 'e8', playedWin, 102),
      beat(groups, 'e1', 'e5', playedWin, 103),
      beat(groups, 'e1', 'e8', playedWin, 104),
      beat(groups, 'e5', 'e8', playedWin, 105),
      beat(groups, 'e2', 'e3', playedWin, 106),
      beat(groups, 'e2', 'e6', playedWin, 107),
      beat(groups, 'e2', 'e7', playedWin, 108),
      beat(groups, 'e3', 'e6', playedWin, 109),
      beat(groups, 'e3', 'e7', playedWin, 110),
      beat(groups, 'e6', 'e7', playedWin, 111),
    ];
    const drawn = projected({ ...input, results: groupResults });
    const semis = [beat(drawn, 'e2', 'e1', dqWin, 200), beat(drawn, 'e4', 'e3', playedWin, 201)];
    const p = projected({ ...input, results: [...groupResults, ...semis] });
    const third = p.stages[1]?.fixtures.find((f) => f.id === 'ko-3rd');
    expect(third).toMatchObject({ derived: true, outcome: { kind: 'walkover' } });
    expect(third === undefined ? null : winnerLoser(third)).toBe('e3>e1');
    expect(p.stages[0]?.standings.find((s) => s.entryId === 'e1')?.disqualified).toBe(true);
    expect(p.stages[1]?.pending.map((f) => pairKey(f.a, f.b))).toEqual([pairKey('e2', 'e4')]);
  });
});

describe('event disqualifications settled over passes (CR-3)', () => {
  // Group of 4 (a b x y), top 2 → a final. x loses twice by disqualification (out at 20); y withdraws
  // by hand at 100; x–y has no result. Knowing only y out (pass 1), x–y is x's walkover, so b is 2nd
  // and takes the final's disqualification loss: with its group one, pass 1 finds b out. Knowing x out
  // from the start (x at 20 < y at 100, the later one wins), x–y is y's walkover, y is 2nd and the
  // final's loser is y: b has one disqualification loss only, so it is not out.
  const plan: TournamentPlan = {
    stages: [
      {
        stageId: 'grp' as StageId,
        formatId: 'round-robin-groups',
        config: { groupCount: 1, qualifiersPerGroup: 2, rules: bo1 },
        advance: { kind: 'top-per-group', count: 2 },
      },
      {
        stageId: 'ko' as StageId,
        formatId: 'single-elimination',
        config: { thirdPlace: false, rules: bo1 },
      },
    ],
  };
  const entries = ['a', 'b', 'x', 'y'].map((id, i) => ({ entryId: id as EntryId, seed: i + 1 }));
  const input = { plan, entries, seed: 's', withdrawn: [out('y', 100)] };
  const groups = projected({ ...input, results: [] });
  const groupResults = [
    beat(groups, 'a', 'x', dqWin, 10),
    beat(groups, 'b', 'x', dqWin, 20),
    beat(groups, 'a', 'b', dqWin, 30),
    beat(groups, 'y', 'b', playedWin, 40),
  ];

  it('flags and derives only what the settled pass finds: an entry found in an earlier pass only is not out', () => {
    const drawn = projected({ ...input, results: groupResults });
    const final = drawn.stages[1]?.fixtures[0];
    expect(final).toMatchObject({ a: 'a', b: 'y' });
    const p = projected({
      ...input,
      results: [...groupResults, { fixtureId: 'ko-r1-m1' as FixtureId, outcome: dqWin, at: 60 }],
    });
    const flags = Object.fromEntries(
      (p.stages[0]?.standings ?? []).map((s) => [s.entryId, s.disqualified]),
    );
    expect(flags).toEqual({ a: false, b: false, x: true, y: false });
    expect(p.stages[0]?.standings.map((s) => s.entryId)).toEqual(['a', 'y', 'b', 'x']);
    expect(p.finalStandings.map((s) => [s.entryId, s.disqualified])).toEqual([
      ['a', false],
      ['y', false],
      ['b', false],
      ['x', true],
    ]);
  });
});

describe('event disqualification in a correction (TR-11)', () => {
  const first = win4('p0', 'p3', dqWin, 100);
  const played = win4('p1', 'p3', playedWin, 200);
  const p2p3 = win4('p2', 'p3', playedWin, 0).fixtureId;

  it('derives the walkover when a correction makes the second disqualification', () => {
    const correction = win4('p1', 'p3', dqWin, 300);
    const sim = simulateCorrection({ ...draw4, results: [first, played], correction, started: [] });
    if (!sim.ok) throw new Error(sim.error.code);
    const f = sim.value.projection.stages[0]?.fixtures.find((x) => x.id === p2p3);
    expect(f).toMatchObject({ derived: true, outcome: { kind: 'walkover' } });
    expect(sim.value.voided).toEqual([]);
    const flag = sim.value.projection.stages[0]?.standings.find((s) => s.entryId === 'p3');
    expect(flag?.disqualified).toBe(true);
  });

  it('removes the walkover and the flag when a correction undoes a disqualification', () => {
    const second = win4('p1', 'p3', dqWin, 200);
    const correction = win4('p1', 'p3', playedWin, 300);
    const sim = simulateCorrection({ ...draw4, results: [first, second], correction, started: [] });
    if (!sim.ok) throw new Error(sim.error.code);
    const f = sim.value.projection.stages[0]?.fixtures.find((x) => x.id === p2p3);
    expect(f).toMatchObject({ status: 'ready' });
    expect(f).not.toHaveProperty('derived');
    const flag = sim.value.projection.stages[0]?.standings.find((s) => s.entryId === 'p3');
    expect(flag?.disqualified).toBe(false);
  });
});
