/**
 * Correction simulation (TR-11, spec §4.5).
 *
 * `__vectors__/corrections.json` is an array of
 * `{ name, results, started, correction, expect: { voided, fixtures } | expectError }` over the
 * J4 tournament (`__vectors__/j4.json`, first vector: plan, entries, seed and results).
 * `results` is how many of J4's results (in order) are already recorded; `started` lists fixture
 * ids whose match has started. `correction` is `{ a, b, outcome }` (the group fixture of that
 * pair, outcome seen from `a`) or `{ fixture, winner, outcome }` (that fixture id, outcome seen
 * from `winner`; a fixture unknown to the projection takes the outcome as given). `expect.voided`
 * is the exact list; `expect.fixtures` pins sides and status of fixtures in the new projection.
 * Every simulation runs twice (determinism), and its projection must equal the strict
 * projection of the corrected results without the voided ones.
 */
import { describe, expect, it } from 'vitest';
import type { GameScore, MatchOutcome } from '../scoring/index.js';
import { seededRandom } from '../shared/random.js';
import { other } from '../shared/side.js';
import type { Fixture, SeededEntry } from './format.js';
import type { GivenResult } from './pipeline/disqualifications.js';
import type { EntryId, FixtureId } from './ids.js';
import { projectTournament, type TournamentProjection } from './pipeline/project.js';
import type { TournamentPlan } from './pipeline/plan.js';
import type { Withdrawal } from './pipeline/withdrawals.js';
import { seedByRating } from './seeding/by-rating.js';
import { simulateCorrection } from './simulate-correction.js';
import j4 from './__vectors__/j4.json' with { type: 'json' };
import corrections from './__vectors__/corrections.json' with { type: 'json' };

type J4Result =
  | { readonly a: string; readonly b: string; readonly outcome: MatchOutcome }
  | { readonly winner: string; readonly outcome: MatchOutcome };

type Correction =
  | { readonly a: string; readonly b: string; readonly outcome: MatchOutcome }
  | { readonly fixture: string; readonly winner: string; readonly outcome: MatchOutcome };

interface CorrectionVector {
  readonly name: string;
  readonly results: number;
  readonly started: readonly string[];
  readonly correction: Correction;
  readonly expect?: {
    readonly voided: readonly string[];
    readonly fixtures: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  };
  readonly expectError?: { readonly code: string; readonly details: Record<string, unknown> };
}

const base = (
  j4 as unknown as readonly {
    plan: TournamentPlan;
    entries: readonly { id: string; rating: number }[];
    seed: string;
    results: readonly J4Result[];
  }[]
)[0];
if (base === undefined) throw new Error('j4.json is empty');
const { plan, seed } = base;
const entries: readonly SeededEntry[] = seedByRating(
  base.entries.map((e) => ({ entryId: e.id as EntryId, rating: e.rating })),
  seededRandom(seed),
);

function mirror(outcome: MatchOutcome): MatchOutcome {
  if (outcome.kind === 'walkover') return { ...outcome, winner: other(outcome.winner) };
  const games = outcome.games.map(([a, b]): GameScore => [b, a]);
  return { ...outcome, winner: other(outcome.winner), games };
}

function project(
  results: readonly GivenResult[],
  withdrawn: readonly Withdrawal[] = [],
  occupied: readonly FixtureId[] = [],
): TournamentProjection {
  const res = projectTournament({ plan, entries, seed, results, withdrawn, occupied });
  if (!res.ok) throw new Error(`project: ${res.error.code} ${JSON.stringify(res.error.details)}`);
  return res.value;
}

const allFixtures = (p: TournamentProjection): readonly Fixture[] =>
  p.stages.flatMap((s) => s.fixtures);
const fixture = (p: TournamentProjection, id: string): Fixture | undefined =>
  allFixtures(p).find((f) => f.id === id);

/** The `GivenResult` for `r` against projection `p`, outcome turned to the fixture's sides (`at` 0: no disqualification). */
function toResult(p: TournamentProjection, r: J4Result | Correction): GivenResult {
  const [first, holds] =
    'fixture' in r
      ? [r.winner, (f: Fixture) => f.id === r.fixture]
      : 'winner' in r
        ? [r.winner, (f: Fixture) => f.status === 'ready' && (f.a === r.winner || f.b === r.winner)]
        : [r.a, (f: Fixture) => (f.a === r.a && f.b === r.b) || (f.a === r.b && f.b === r.a)];
  const fixture = allFixtures(p).find(holds);
  if (fixture === undefined && 'fixture' in r) {
    return { fixtureId: r.fixture as FixtureId, outcome: r.outcome, at: 0 };
  }
  if (fixture === undefined) throw new Error(`no fixture for ${JSON.stringify(r)}`);
  return {
    fixtureId: fixture.id,
    outcome: fixture.b === first ? mirror(r.outcome) : r.outcome,
    at: 0,
  };
}

/** J4's results in order, as fixture results. */
const j4Results: readonly GivenResult[] = base.results.reduce<GivenResult[]>(
  (done, r) => [...done, toResult(project(done), r)],
  [],
);

describe('simulateCorrection: vectors', () => {
  for (const v of corrections as unknown as readonly CorrectionVector[]) {
    it(v.name, () => {
      const results = j4Results.slice(0, v.results);
      const correction = toResult(project(results), v.correction);
      const started = v.started as readonly FixtureId[];
      const run = () => simulateCorrection({ plan, entries, seed, results, correction, started });
      const sim = run();
      expect(run()).toEqual(sim);
      if (v.expectError !== undefined) {
        expect(sim).toEqual({ ok: false, error: v.expectError });
        return;
      }
      if (!sim.ok) throw new Error(`simulate: ${sim.error.code}`);
      expect(sim.value.voided).toEqual(v.expect?.voided);
      const fixtures = allFixtures(sim.value.projection);
      for (const [id, want] of Object.entries(v.expect?.fixtures ?? {})) {
        expect(
          fixtures.find((f) => f.id === id),
          id,
        ).toMatchObject(want);
      }
      const voided = new Set<string>(sim.value.voided);
      const corrected = results.map((r) => (r.fixtureId === correction.fixtureId ? correction : r));
      expect(sim.value.projection).toEqual(
        project(corrected.filter((r) => !voided.has(r.fixtureId))),
      );
    });
  }
});

describe('simulateCorrection', () => {
  const groupsOnly = j4Results.slice(0, 18);

  it('passes an error of the current projection through', () => {
    const [first] = j4Results;
    if (first === undefined) throw new Error('no results');
    const broken = [first, first];
    expect(
      simulateCorrection({
        plan,
        entries,
        seed,
        results: broken,
        correction: first,
        started: [],
      }),
    ).toEqual({
      ok: false,
      error: { code: 'DUPLICATE_RESULT', details: { fixtureId: first.fixtureId } },
    });
  });

  it('applies the corrected outcome to its fixture', () => {
    const [first] = groupsOnly;
    if (first === undefined) throw new Error('no results');
    const correction = { ...first, outcome: mirror(first.outcome) };
    const sim = simulateCorrection({
      plan,
      entries,
      seed,
      results: groupsOnly,
      correction,
      started: [],
    });
    if (!sim.ok) throw new Error(sim.error.code);
    const fixture = allFixtures(sim.value.projection).find((f) => f.id === first.fixtureId);
    expect(fixture?.outcome).toEqual(correction.outcome);
  });

  it('never voids the corrected fixture, even when it is in started', () => {
    const results = j4Results.slice(0, 19);
    const qf = results[18];
    if (qf === undefined) throw new Error('no quarter-final');
    const correction = { ...qf, outcome: mirror(qf.outcome) };
    const sim = simulateCorrection({
      plan,
      entries,
      seed,
      results,
      correction,
      started: [qf.fixtureId],
    });
    expect(sim.ok && sim.value.voided).toEqual([]);
  });

  it('reports started ids that are no fixture of the tournament as ignoredStarted, sorted', () => {
    const [first] = groupsOnly;
    if (first === undefined) throw new Error('no results');
    const started = ['ko-r9-m9', 'grp-g9-r1-m1', first.fixtureId] as FixtureId[];
    const sim = simulateCorrection({
      plan,
      entries,
      seed,
      results: groupsOnly,
      correction: first,
      started,
    });
    expect(sim.ok && sim.value.voided).toEqual([]);
    expect(sim.ok && sim.value.ignoredStarted).toEqual(['grp-g9-r1-m1', 'ko-r9-m9']);
  });

  it('lists a repeated started id once in ignoredStarted and voids nothing twice', () => {
    const [first] = groupsOnly;
    if (first === undefined) throw new Error('no results');
    const started = ['ko-r9-m9', 'ko-r9-m9', first.fixtureId, first.fixtureId] as FixtureId[];
    const sim = simulateCorrection({
      plan,
      entries,
      seed,
      results: groupsOnly,
      correction: first,
      started,
    });
    expect(sim.ok && sim.value.voided).toEqual([]);
    expect(sim.ok && sim.value.ignoredStarted).toEqual(['ko-r9-m9']);
  });

  it('reports no ignoredStarted when every started id is a fixture', () => {
    const [first] = groupsOnly;
    if (first === undefined) throw new Error('no results');
    const sim = simulateCorrection({
      plan,
      entries,
      seed,
      results: groupsOnly,
      correction: first,
      started: [first.fixtureId],
    });
    expect(sim.ok && sim.value.ignoredStarted).toEqual([]);
  });
});

describe('simulateCorrection: derived walkovers (TR-10)', () => {
  const groupsOnly = j4Results.slice(0, 18);
  const threeNil: MatchOutcome = {
    kind: 'played',
    winner: 'A',
    games: [
      [11, 5],
      [11, 6],
      [11, 7],
    ],
  };
  /** p04 beats p03: g3's winner and runner-up swap, so ko-r1-m2 and ko-r1-m3 are re-paired. */
  const swapG3 = toResult(project(groupsOnly), { a: 'p04', b: 'p03', outcome: threeNil });
  const out = (entryId: string): Withdrawal[] => [{ entryId: entryId as EntryId, at: 1 }];

  function simulate(
    results: readonly GivenResult[],
    withdrawn: readonly Withdrawal[],
    occupied: readonly FixtureId[] = [],
  ) {
    const run = () =>
      simulateCorrection({
        plan,
        entries,
        seed,
        results,
        withdrawn,
        occupied,
        correction: swapG3,
        started: occupied,
      });
    const sim = run();
    expect(run()).toEqual(sim);
    if (!sim.ok) throw new Error(`simulate: ${sim.error.code}`);
    const voided = new Set<string>(sim.value.voided);
    const corrected = results.map((r) => (r.fixtureId === swapG3.fixtureId ? swapG3 : r));
    // The shown projection voids nothing more: every kept result or live match keeps its sides.
    const current = project(results, withdrawn, occupied);
    for (const id of [...results.map((r) => r.fixtureId), ...occupied]) {
      if (voided.has(id) || id === swapG3.fixtureId) continue;
      const shown = fixture(sim.value.projection, id);
      expect([shown?.a, shown?.b], `${id} kept`).toEqual([
        fixture(current, id)?.a,
        fixture(current, id)?.b,
      ]);
    }
    // What the read path shows once the voids are confirmed: a voided live match no longer occupies.
    expect(sim.value.projection).toEqual(
      project(
        corrected.filter((r) => !voided.has(r.fixtureId)),
        withdrawn,
        occupied.filter((id) => !voided.has(id)),
      ),
    );
    return sim.value;
  }

  it('never voids a derived fixture whose sides change: there is no match to void', () => {
    const withdrawn = out('p02');
    expect(fixture(project(groupsOnly, withdrawn), 'ko-r1-m2')).toMatchObject({
      a: 'p02',
      b: 'p03',
      derived: true,
    });
    const sim = simulate(groupsOnly, withdrawn);
    expect(sim.voided).toEqual([]);
    expect(fixture(sim.projection, 'ko-r1-m2')).toMatchObject({
      a: 'p02',
      b: 'p04',
      outcome: { kind: 'walkover', winner: 'B' },
      derived: true,
    });
  });

  it('voids a given result downstream of a derived walkover, but not the walkover', () => {
    const withdrawn = out('p02');
    const semi = toResult(project(groupsOnly, withdrawn), { winner: 'p01', outcome: threeNil });
    expect(semi.fixtureId).toBe('ko-r2-m1');
    const sim = simulate([...groupsOnly, semi], withdrawn);
    expect(sim.voided).toEqual(['ko-r2-m1']);
    expect(fixture(sim.projection, 'ko-r2-m1')).toMatchObject({
      a: 'p01',
      b: 'p04',
      status: 'ready',
    });
  });

  it('voids a given result whose fixture now meets a withdrawn entry, then derives it', () => {
    const withdrawn = out('p03');
    const quarter = j4Results[19];
    if (quarter === undefined) throw new Error('no quarter-final');
    expect(quarter.fixtureId).toBe('ko-r1-m3');
    const sim = simulate([...groupsOnly, quarter], withdrawn);
    expect(sim.voided).toEqual(['ko-r1-m3']);
    expect(fixture(sim.projection, 'ko-r1-m3')).toMatchObject({
      a: 'p06',
      b: 'p03',
      outcome: { kind: 'walkover', winner: 'A' },
      derived: true,
    });
    const reopened = fixture(sim.projection, 'ko-r1-m2');
    expect(reopened).toMatchObject({ a: 'p02', b: 'p04', status: 'ready' });
    expect(reopened).not.toHaveProperty('derived');
  });

  it('previews a voided live match of a withdrawn entry as the derived walkover the read path will show', () => {
    // ko-r1-m2 (p02 v p03) has a live match when p02 withdraws; the correction re-pairs it to
    // p02 v p04, so that match is voided and the fixture is no longer occupied.
    const withdrawn = out('p02');
    const occupied = ['ko-r1-m2' as FixtureId];
    const now = fixture(project(groupsOnly, withdrawn, occupied), 'ko-r1-m2');
    expect(now).toMatchObject({ a: 'p02', b: 'p03', status: 'ready' });
    expect(now).not.toHaveProperty('derived');
    const sim = simulate(groupsOnly, withdrawn, occupied);
    expect(sim.voided).toEqual(['ko-r1-m2']);
    expect(fixture(sim.projection, 'ko-r1-m2')).toMatchObject({
      a: 'p02',
      b: 'p04',
      outcome: { kind: 'walkover', winner: 'B' },
      derived: true,
    });
    expect(fixture(sim.projection, 'ko-r2-m1')).toMatchObject({
      a: 'p01',
      b: 'p04',
      status: 'ready',
    });
  });

  it('keeps an occupied fixture the correction does not void out of the derivation', () => {
    // p04 withdraws with a live match in ko-r1-m3 (p06 v p04); a correction inside g1 keeps it.
    const withdrawn = out('p04');
    const occupied = ['ko-r1-m3' as FixtureId];
    const [first] = groupsOnly;
    if (first === undefined) throw new Error('no results');
    const sim = simulateCorrection({
      plan,
      entries,
      seed,
      results: groupsOnly,
      withdrawn,
      occupied,
      correction: first,
      started: occupied,
    });
    if (!sim.ok) throw new Error(sim.error.code);
    expect(sim.value.voided).toEqual([]);
    const live = fixture(sim.value.projection, 'ko-r1-m3');
    expect(live).toMatchObject({ a: 'p06', b: 'p04', status: 'ready' });
    expect(live).not.toHaveProperty('derived');
    expect(sim.value.projection).toEqual(project(groupsOnly, withdrawn, occupied));
  });
});
