import { describe, expect, it } from 'vitest';
import {
  CorrectFixtureInput,
  CreateTournamentInput,
  DrawTournamentInput,
  FixtureMatchInput,
  FixtureResultInput,
  ListTournamentsInput,
  TournamentEntryInput,
  TournamentIdInput,
  TournamentPlan,
  TournamentSummaryView,
  TournamentView,
  UpdateTournamentInput,
  VoidMatchInput,
} from './tournaments.js';

const t = 't1';
const plan = {
  stages: [
    {
      stageId: 'grp',
      formatId: 'round-robin',
      config: { rules: {} },
      advance: { kind: 'top-per-group', count: 2 },
    },
    { stageId: 'ko', formatId: 'knockout', config: {} },
  ],
};
const outcome = { kind: 'walkover', winner: 'A' };

describe('TournamentPlan', () => {
  it('accepts one to four stages', () => {
    expect(TournamentPlan.safeParse(plan).success).toBe(true);
  });
  it.each([
    ['upper-case stage id', { stages: [{ stageId: 'Grp', formatId: 'f', config: {} }] }],
    ['digit-first stage id', { stages: [{ stageId: '1a', formatId: 'f', config: {} }] }],
    ['17-char stage id', { stages: [{ stageId: 'a'.repeat(17), formatId: 'f', config: {} }] }],
    ['no stages', { stages: [] }],
    [
      'five stages',
      {
        stages: ['a', 'b', 'c', 'd', 'e'].map((stageId) => ({
          stageId,
          formatId: 'f',
          config: {},
        })),
      },
    ],
    ['array config', { stages: [{ stageId: 'a', formatId: 'f', config: [] }] }],
    [
      'advance count 0',
      {
        stages: [
          { stageId: 'a', formatId: 'f', config: {}, advance: { kind: 'top-per-group', count: 0 } },
        ],
      },
    ],
    [
      'unknown advance kind',
      { stages: [{ stageId: 'a', formatId: 'f', config: {}, advance: { kind: 'x', count: 1 } }] },
    ],
    ['unknown key', { stages: [{ stageId: 'a', formatId: 'f', config: {}, extra: 1 }] }],
  ])('rejects %s', (_n, value) => {
    expect(TournamentPlan.safeParse(value).success).toBe(false);
  });
});

describe('CreateTournamentInput / UpdateTournamentInput', () => {
  const base = { leagueId: 'l', name: '  Cup ', rated: true, plan };
  it('trims the name; dates are optional', () => {
    expect(CreateTournamentInput.parse(base).name).toBe('Cup');
  });
  it('accepts dates', () => {
    expect(
      CreateTournamentInput.safeParse({ ...base, startsOn: '2026-12-05', endsOn: '2026-12-06' })
        .success,
    ).toBe(true);
  });
  it.each([
    ['endsOn not a date', { endsOn: '2026-13' }],
    ['startsOn not a date', { startsOn: 'tomorrow' }],
    ['startsOn not a calendar day', { startsOn: '2026-02-29' }],
    ['endsOn not a calendar day', { endsOn: '2026-04-31' }],
    ['empty name', { name: '   ' }],
    ['61-char name', { name: 'x'.repeat(61) }],
    ['no rated', { rated: undefined }],
  ])('create rejects %s', (_n, patch) => {
    expect(CreateTournamentInput.safeParse({ ...base, ...patch }).success).toBe(false);
  });
  it('update needs only the id and rejects a bad date', () => {
    expect(UpdateTournamentInput.safeParse({ tournamentId: t }).success).toBe(true);
    expect(UpdateTournamentInput.safeParse({ tournamentId: t, endsOn: 'x' }).success).toBe(false);
    expect(
      UpdateTournamentInput.safeParse({ tournamentId: t, startsOn: '2026-13-01' }).success,
    ).toBe(false);
    expect(UpdateTournamentInput.safeParse({ tournamentId: t, plan }).success).toBe(true);
  });
  it('update takes null to clear a date', () => {
    expect(UpdateTournamentInput.parse({ tournamentId: t, startsOn: null, endsOn: null })).toEqual({
      tournamentId: t,
      startsOn: null,
      endsOn: null,
    });
  });
});

describe('id inputs', () => {
  it('accept their fields and reject extras', () => {
    expect(TournamentEntryInput.safeParse({ tournamentId: t, playerId: 'p' }).success).toBe(true);
    expect(TournamentIdInput.safeParse({ tournamentId: t }).success).toBe(true);
    expect(ListTournamentsInput.safeParse({ leagueId: 'l' }).success).toBe(true);
    expect(VoidMatchInput.safeParse({ tournamentId: t, fixtureId: 'f' }).success).toBe(true);
    expect(TournamentIdInput.safeParse({ tournamentId: t, x: 1 }).success).toBe(false);
    expect(TournamentEntryInput.safeParse({ tournamentId: t }).success).toBe(false);
  });
});

describe('DrawTournamentInput', () => {
  it('requires order for manual', () => {
    expect(DrawTournamentInput.safeParse({ tournamentId: t, method: 'manual' }).success).toBe(
      false,
    );
    expect(
      DrawTournamentInput.safeParse({ tournamentId: t, method: 'manual', order: ['a', 'b'] })
        .success,
    ).toBe(true);
  });
  it.each(['rating', 'random'])('rejects an order with %s', (method) => {
    expect(DrawTournamentInput.safeParse({ tournamentId: t, method, order: ['a'] }).success).toBe(
      false,
    );
    expect(DrawTournamentInput.safeParse({ tournamentId: t, method }).success).toBe(true);
  });
  it('rejects an unknown method', () => {
    expect(DrawTournamentInput.safeParse({ tournamentId: t, method: 'x' }).success).toBe(false);
  });
});

describe('fixture inputs', () => {
  it('FixtureMatchInput', () => {
    const ok = { tournamentId: t, fixtureId: 'f', firstServer: 'A', leftSide: 'B' };
    expect(FixtureMatchInput.safeParse(ok).success).toBe(true);
    expect(FixtureMatchInput.safeParse({ ...ok, leftSide: 'C' }).success).toBe(false);
  });
  it('FixtureResultInput takes an outcome, playedAt and confirmation', () => {
    const ok = {
      tournamentId: t,
      fixtureId: 'f',
      outcome,
      playedAt: 5,
      confirmation: { confirmed: true },
    };
    expect(FixtureResultInput.safeParse(ok).success).toBe(true);
    expect(FixtureResultInput.safeParse({ ...ok, outcome: { kind: 'x' } }).success).toBe(false);
    expect(
      FixtureResultInput.safeParse({ ...ok, confirmation: { confirmed: false } }).success,
    ).toBe(false);
  });
  it('CorrectFixtureInput bounds the reason and lists confirmVoided', () => {
    const ok = {
      tournamentId: t,
      fixtureId: 'f',
      outcome,
      reason: 'typo',
      confirmVoided: ['a', 'b'],
    };
    expect(CorrectFixtureInput.safeParse(ok).success).toBe(true);
    expect(CorrectFixtureInput.safeParse({ ...ok, reason: '' }).success).toBe(false);
    expect(CorrectFixtureInput.safeParse({ ...ok, reason: 'x'.repeat(201) }).success).toBe(false);
    expect(CorrectFixtureInput.safeParse({ ...ok, confirmVoided: [''] }).success).toBe(false);
    const noReason = { ...ok, reason: undefined };
    expect(CorrectFixtureInput.safeParse(noReason).success).toBe(false);
  });
});

describe('views', () => {
  const standing = {
    playerId: 'p',
    rank: 1,
    groupId: 'g1',
    played: 1,
    won: 1,
    lost: 0,
    matchPoints: 2,
    gamesWon: 3,
    gamesLost: 0,
    pointsWon: 33,
    pointsLost: 10,
    decidedBy: null,
    provisional: false,
    disqualified: false,
  };
  const fixture = {
    id: 'ko:1:0',
    round: 1,
    a: { kind: 'player', playerId: 'p' },
    b: { kind: 'slot', stageId: 'grp', groupId: 'g1', position: 2 },
    status: 'ready',
    outcome: null,
    matchId: null,
    matchStatus: null,
    derived: false,
  };
  const view = {
    id: t,
    leagueId: 'l',
    name: 'Cup',
    startsOn: null,
    endsOn: null,
    rated: true,
    status: 'drawn',
    complete: false,
    version: '3.7',
    plan,
    entries: [{ playerId: 'p', seed: 1, withdrawn: false }],
    stages: [
      {
        stageId: 'grp',
        formatId: 'round-robin',
        fixtures: [fixture, { ...fixture, b: { kind: 'empty' }, status: 'bye' }],
        pending: ['ko:1:0'],
        standings: [standing],
        drawNotes: { relaxed: [{ kind: 'separation', level: 1, reason: 'budget' }] },
      },
    ],
    finalStandings: [{ ...standing, decidedBy: 'lot', provisional: true }],
  };
  it('TournamentView accepts a full view', () => {
    expect(TournamentView.safeParse(view).success).toBe(true);
  });
  it('requires the TR-12 disqualified flag on every standing, as a boolean', () => {
    const flagged = { ...view, finalStandings: [{ ...standing, disqualified: true }] };
    expect(TournamentView.safeParse(flagged).success).toBe(true);
    const unflagged = Object.fromEntries(
      Object.entries(standing).filter(([key]) => key !== 'disqualified'),
    );
    expect(TournamentView.safeParse({ ...view, finalStandings: [unflagged] }).success).toBe(false);
    const wrong = { ...view, finalStandings: [{ ...standing, disqualified: 'yes' }] };
    expect(TournamentView.safeParse(wrong).success).toBe(false);
  });
  it('rejects an unknown status, side kind and decidedBy', () => {
    expect(TournamentView.safeParse({ ...view, status: 'done' }).success).toBe(false);
    const bad = {
      ...view,
      stages: [{ ...view.stages[0], fixtures: [{ ...fixture, a: { kind: 'x' } }] }],
    };
    expect(TournamentView.safeParse(bad).success).toBe(false);
    expect(
      TournamentView.safeParse({ ...view, finalStandings: [{ ...standing, decidedBy: 'coin' }] })
        .success,
    ).toBe(false);
  });
  it('TournamentSummaryView', () => {
    const summary = {
      id: view.id,
      leagueId: view.leagueId,
      name: view.name,
      startsOn: view.startsOn,
      endsOn: view.endsOn,
      rated: view.rated,
      status: view.status,
      complete: view.complete,
      version: view.version,
    };
    expect(TournamentSummaryView.safeParse(summary).success).toBe(true);
    expect(TournamentSummaryView.safeParse(view).success).toBe(false);
  });
});
