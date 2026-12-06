import { describe, expect, it } from 'vitest';
import {
  AppendEventsInput,
  AppendEventsOutput,
  LiveMatchState,
  MatchView,
  StartMatchInput,
} from './matches.js';

const leagueId = '00000000-0001-7000-8000-000000000001';
const a = '00000000-0002-7000-8000-000000000001';
const b = '00000000-0003-7000-8000-000000000001';
const eventId = '00000000-0004-7000-8000-000000000001';
const rules = {
  gamesToWin: 3,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
};
const start = { leagueId, a, b, firstServer: 'A', leftSide: 'B' };
const point = { eventId, event: { type: 'point.won', side: 'A' } };

describe('StartMatchInput', () => {
  it('defaults rated to true and leaves rules optional', () => {
    expect(StartMatchInput.parse(start)).toEqual({ ...start, rated: true });
  });

  it('keeps a friendly match and passes rules through unjudged', () => {
    const r = StartMatchInput.parse({ ...start, rated: false, rules: { gamesToWin: 9 } });
    expect(r.rated).toBe(false);
    expect(r.rules).toEqual({ gamesToWin: 9 });
  });

  it.each([
    ['a bad first server', { firstServer: 'C' }, 'firstServer'],
    ['a missing left side', { leftSide: undefined }, 'leftSide'],
    ['an empty player', { a: '' }, 'a'],
    ['array rules', { rules: [] }, 'rules'],
    ['a non-boolean rated', { rated: 'yes' }, 'rated'],
  ])('rejects %s', (_n, patch, path) => {
    const r = StartMatchInput.safeParse({ ...start, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([path]);
  });

  it('rejects unknown keys', () => {
    expect(StartMatchInput.safeParse({ ...start, x: 1 }).success).toBe(false);
  });
});

describe('AppendEventsInput', () => {
  const input = { matchId: a, events: [point] };

  it('accepts 1 to 100 events and an optional confirmation', () => {
    expect(AppendEventsInput.parse(input)).toEqual(input);
    const full = { ...input, events: Array.from({ length: 100 }, (_, i) => withId(point, i)) };
    expect(AppendEventsInput.safeParse(full).success).toBe(true);
    expect(
      AppendEventsInput.safeParse({ ...input, confirmation: { confirmed: true } }).success,
    ).toBe(true);
  });

  it('rejects an empty batch and one of 101 events', () => {
    expect(AppendEventsInput.safeParse({ ...input, events: [] }).success).toBe(false);
    const big = { ...input, events: Array.from({ length: 101 }, (_, i) => withId(point, i)) };
    expect(AppendEventsInput.safeParse(big).success).toBe(false);
  });

  it('rejects an event the scoring schema rejects', () => {
    const r = AppendEventsInput.safeParse({
      ...input,
      events: [{ eventId, event: { type: 'expedite.started' } }],
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path.slice(0, 3)).toEqual(['events', 0, 'event']);
  });

  it.each([
    ['not a uuid', 'x'],
    ['a v4 uuid', '00000000-0004-4000-8000-000000000001'],
    ['an upper-case uuid', '0000000A-0004-7000-8000-000000000001'],
  ])('rejects an event id that is %s', (_n, id) => {
    const r = AppendEventsInput.safeParse({ ...input, events: [{ ...point, eventId: id }] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['events', 0, 'eventId']);
  });

  it('rejects one event id twice in a batch', () => {
    const r = AppendEventsInput.safeParse({ ...input, events: [point, point] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['events', 1, 'eventId']);
  });

  it('accepts only confirmed: true', () => {
    expect(
      AppendEventsInput.safeParse({ ...input, confirmation: { confirmed: false } }).success,
    ).toBe(false);
  });
});

const card = { warned: false, yellowReds: 0, penaltyPointsAwarded: 0 };
const state = {
  status: 'in-progress',
  rules,
  games: [[11, 3]],
  current: [2, 1],
  gamesWon: { A: 1, B: 0 },
  gamePoint: null,
  matchPoint: null,
  isDecidingGame: false,
  timeoutsUsed: { A: false, B: false },
  cards: { A: card, B: card },
  suspendedBy: null,
  expedite: false,
  server: 'A',
  receiver: 'B',
  leftEnd: 'B',
  winner: null,
  outcome: null,
};
const view = {
  id: a,
  leagueId,
  a,
  b,
  rules,
  rated: true,
  mode: 'live',
  status: 'live',
  outcome: null,
  playedAt: 1,
  endedAt: null,
  confirmation: null,
  tournament: null,
};

describe('LiveMatchState', () => {
  it('accepts an in-progress state', () => {
    expect(LiveMatchState.safeParse(state).success).toBe(true);
  });

  it('rejects a state that is over', () => {
    expect(LiveMatchState.safeParse({ ...state, status: 'finished' }).success).toBe(false);
    expect(LiveMatchState.safeParse({ ...state, server: null }).success).toBe(false);
  });

  it('rejects a yellow-red count above 2', () => {
    const cards = { A: { ...card, yellowReds: 3 }, B: card };
    expect(LiveMatchState.safeParse({ ...state, cards }).success).toBe(false);
  });
});

describe('MatchView', () => {
  it('carries the state of a live match', () => {
    expect(MatchView.safeParse({ ...view, state }).success).toBe(true);
  });

  it('carries the outcome and confirmation of a finished match', () => {
    const finished = {
      ...view,
      status: 'finished',
      outcome: { kind: 'played', winner: 'A', games: [[11, 3]] },
      confirmation: { by: a, at: 2 },
      endedAt: 2,
    };
    expect(MatchView.safeParse(finished).success).toBe(true);
    expect(MatchView.safeParse({ ...finished, endedAt: -1 }).success).toBe(false);
    const withoutEnd = Object.fromEntries(
      Object.entries(finished).filter(([k]) => k !== 'endedAt'),
    );
    expect(MatchView.safeParse(withoutEnd).success).toBe(false);
  });

  it('rejects an unknown mode or status', () => {
    expect(MatchView.safeParse({ ...view, mode: 'x' }).success).toBe(false);
    expect(MatchView.safeParse({ ...view, status: 'paused' }).success).toBe(false);
  });

  it('rejects an empty league id', () => {
    expect(MatchView.safeParse({ ...view, leagueId: '' }).success).toBe(false);
  });

  it('carries the tournament link of a voided tournament match (spec 4b §5.2)', () => {
    const tournament = { tournamentId: b, fixtureId: 'ko-r1-m1' };
    const voided = { ...view, status: 'voided', tournament };
    expect(MatchView.parse(voided)).toEqual(voided);
    expect(MatchView.safeParse({ ...view, tournament: undefined }).success).toBe(false);
    expect(MatchView.safeParse({ ...view, tournament: { tournamentId: b } }).success).toBe(false);
  });
});

describe('AppendEventsOutput', () => {
  it('counts appended and acknowledged events', () => {
    expect(AppendEventsOutput.safeParse({ appended: 1, acknowledged: 0, view }).success).toBe(true);
    expect(AppendEventsOutput.safeParse({ appended: -1, acknowledged: 0, view }).success).toBe(
      false,
    );
  });
});

function withId(e: typeof point, i: number) {
  return { ...e, eventId: `00000000-0004-7000-8000-${String(i).padStart(12, '0')}` };
}
