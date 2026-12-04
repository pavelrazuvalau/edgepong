import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Side } from '../shared/side.js';
import type { ScoreEvent } from './events.js';
import { foldMatch } from './fold.js';
import { initialFoldState, toMatchState, type FoldState } from './fold-state.js';
import type { MatchOutcome } from './outcome.js';
import { scoringPresets } from './rules.js';
import type { MatchState } from './state.js';

type Of<S extends MatchState['status']> = Extract<MatchState, { status: S }>;

const rules = (gamesToWin: 1 | 2 | 3) => {
  const preset = scoringPresets.get('ittf-11');
  if (!preset.ok) throw new Error('ittf-11 preset missing');
  return preset.value.rules(gamesToWin);
};

const started: ScoreEvent = { type: 'match.started', firstServer: 'A', sides: { left: 'A' } };
const points = (run: string): ScoreEvent[] =>
  [...run].map((c) => ({ type: 'point.won', side: c === 'A' ? 'A' : 'B' }));

describe('MatchState union (types)', () => {
  it('narrows by status', () => {
    expectTypeOf<Of<'not-started'>['server']>().toEqualTypeOf<null>();
    expectTypeOf<Of<'not-started'>['leftEnd']>().toEqualTypeOf<null>();
    expectTypeOf<Of<'not-started'>['outcome']>().toEqualTypeOf<null>();
    expectTypeOf<Of<'in-progress'>['server']>().toEqualTypeOf<Side>();
    expectTypeOf<Of<'in-progress'>['receiver']>().toEqualTypeOf<Side>();
    expectTypeOf<Of<'in-progress'>['leftEnd']>().toEqualTypeOf<Side>();
    expectTypeOf<Of<'in-progress'>['winner']>().toEqualTypeOf<null>();
    expectTypeOf<Of<'finished'>['server']>().toEqualTypeOf<null>();
    expectTypeOf<Of<'finished'>['winner']>().toEqualTypeOf<Side>();
    expectTypeOf<Of<'finished'>['outcome']>().toEqualTypeOf<MatchOutcome>();
    // `abandoned` with reason `other` has neither winner nor outcome.
    expectTypeOf<Of<'abandoned'>['winner']>().toEqualTypeOf<Side | null>();
    expectTypeOf<Of<'abandoned'>['outcome']>().toEqualTypeOf<MatchOutcome | null>();
  });
});

describe('MatchState union (runtime)', () => {
  it('a folded finished vector is the finished variant with an outcome', () => {
    // bo5-straight.json: "server and receiver are null once the match is finished".
    const r = foldMatch(rules(1), [started, ...points('AAAAAAAAAAA')]);
    expect(r.ok).toBe(true);
    const state = r.ok ? r.value : null;
    expect(state !== null && state.status === 'finished' && state.outcome !== null).toBe(true);
    if (state?.status === 'finished') expectTypeOf(state.winner).toEqualTypeOf<Side>();
  });

  it('an abandoned match without a winner has no outcome', () => {
    const r = foldMatch(rules(2), [started, { type: 'match.abandoned', reason: 'other' }]);
    expect(r.ok && r.value).toMatchObject({ status: 'abandoned', winner: null, outcome: null });
  });

  it('a walkover before the start is abandoned with a winner and no left end', () => {
    const r = foldMatch(rules(2), [{ type: 'match.abandoned', reason: 'walkover', winner: 'B' }]);
    expect(r.ok && r.value).toMatchObject({
      status: 'abandoned',
      winner: 'B',
      outcome: { kind: 'walkover', winner: 'B' },
      leftEnd: null,
      server: null,
    });
  });
});

describe('toMatchState invariants', () => {
  const initial = initialFoldState(rules(2));
  const inPlay: FoldState = {
    ...initial,
    status: 'in-progress',
    server: 'A',
    receiver: 'B',
    leftEnd: 'A',
  };
  const outcome: MatchOutcome = { kind: 'walkover', winner: 'A' };

  it.each<[string, FoldState]>([
    ['not-started with a server', { ...initial, server: 'A' }],
    ['in-progress with a result', { ...inPlay, winner: 'A', outcome }],
    ['in-progress without a server', { ...inPlay, server: null }],
    ['over with a server', { ...inPlay, status: 'abandoned', winner: 'A', outcome }],
    ['finished without an outcome', { ...initial, status: 'finished', winner: 'A' }],
    ['abandoned with a winner only', { ...initial, status: 'abandoned', winner: 'A' }],
  ])('throws on %s', (_name, s) => {
    expect(() => toMatchState(s)).toThrow(/^Invalid fold state: /);
  });
});
