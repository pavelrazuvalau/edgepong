import type { MatchOutcome } from '@edgepong/contracts';
import type { FixtureId } from '@edgepong/domain/tournament';
import { describe, expect, it } from 'vitest';
import { leaderboard, refreshRating } from '../rating/index.js';
import { appError } from '../shared/app-core-error.js';
import { ChangeSet } from '../shared/change-set.js';
import type { LeagueId, TournamentId } from '../shared/ids.js';
import type { ReadTx, Store } from '../shared/store.js';
import { commitVoid, seedLinkedMatch } from '../testing/linked-matches.js';
import {
  batch,
  BO1,
  leagueWithTwo,
  OPPONENT_ID,
  points,
  recordJ3,
} from '../testing/match-fixtures.js';
import { ACTOR_ID } from '../testing/use-case-setup.js';
import { appendEvents } from './commands/append-events.command.js';
import { verifyMatches } from './queries/verify-matches.query.js';
import { bumpHistory } from './history.js';
import { correctLinkedMatch, linkedMatchDraft, voidMatch } from './linked-match.js';
import { bumpTournamentHistory } from './tournament-history.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const T = '00000000-0009-7000-8000-00000000000a' as TournamentId;
const link = { tournamentId: T, fixtureId: 'g-1' as FixtureId };
const confirmed = { confirmation: { confirmed: true } } as const;
const elevenThree = batch(1, [...points('B', 3), ...points('A', 11)]);
const played: MatchOutcome = { kind: 'played', winner: 'A', games: [[11, 3]] };
const reversed: MatchOutcome = { kind: 'played', winner: 'B', games: [[5, 11]] };

const seed = (s: Setup, patch: { outcome?: MatchOutcome; rated?: boolean } = {}) =>
  seedLinkedMatch(s.deps, {
    leagueId: s.leagueId,
    a: ACTOR_ID,
    b: OPPONENT_ID,
    rules: BO1,
    rated: true,
    link,
    now: s.clock.now(),
    ...patch,
  });

const stored = (s: Setup, matchId: string) =>
  s.deps.store.read(async (tx) => ({
    match: await tx.get('match', matchId),
    events: await tx.byIndex('matchEvent', 'byMatch', matchId),
    league: (await tx.get('leagueHistory', s.leagueId))?.version,
    tournament: (await tx.get('tournamentHistory', T))?.version,
  }));

/** A store that keeps the kinds written by each commit. */
function recordingStore(inner: Store) {
  const commits: string[][] = [];
  const store: Store = {
    read: (fn) => inner.read(fn),
    replaceAll: (records) => inner.replaceAll(records),
    commit: (changes) => {
      commits.push(changes.changes.map((c) => `${c.op} ${c.kind}`));
      return inner.commit(changes);
    },
  };
  return { store, commits };
}

describe('linkedMatchDraft (spec 4b §5.2)', () => {
  const args = {
    leagueId: '00000000-0008-7000-8000-000000000001' as LeagueId,
    a: ACTOR_ID,
    b: OPPONENT_ID,
    rules: BO1,
    rated: false,
    link,
    playedAt: 40,
    now: 50,
  };

  it('builds a live match with the link and no outcome', async () => {
    const { deps } = await leagueWithTwo();
    const draft = linkedMatchDraft(deps, {
      ...args,
      mode: 'live',
      outcome: null,
      confirmation: null,
    });
    expect(draft).toEqual({
      id: expect.any(String) as string,
      leagueId: args.leagueId,
      a: ACTOR_ID,
      b: OPPONENT_ID,
      players: [ACTOR_ID, OPPONENT_ID],
      rules: BO1,
      rated: false,
      mode: 'live',
      status: 'live',
      outcome: null,
      playedAt: 40,
      endedAt: null,
      confirmation: null,
      deletedAt: null,
      tournament: link,
      createdAt: 50,
      updatedAt: 50,
    });
  });

  it('builds a finished after-the-fact match with its outcome and confirmation', async () => {
    const { deps } = await leagueWithTwo();
    const confirmation = { by: ACTOR_ID, at: 50 };
    const draft = linkedMatchDraft(deps, {
      ...args,
      mode: 'after-the-fact',
      outcome: played,
      confirmation,
    });
    expect(draft).toMatchObject({
      mode: 'after-the-fact',
      status: 'finished',
      outcome: played,
      playedAt: 40,
      // Ended at the time of play, not at the command (`now` 50).
      endedAt: 40,
      confirmation,
      tournament: link,
    });
  });
});

describe('a linked live match scored with matches.appendEvents', () => {
  it('finishing it bumps tournamentHistory and leagueHistory in the commit that ends it', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    const recording = recordingStore(s.deps.store);
    const deps = { ...s.deps, store: recording.store };
    const r = await appendEvents(deps)(s.ctx, {
      matchId: match.id,
      events: elevenThree,
      ...confirmed,
    });
    expect(r).toMatchObject({ ok: true, value: { value: { view: { status: 'finished' } } } });
    expect(recording.commits).toHaveLength(1);
    expect(recording.commits[0]).toEqual(
      expect.arrayContaining(['put match', 'put leagueHistory', 'put tournamentHistory']),
    );
    expect(await stored(s, match.id)).toMatchObject({ league: 1, tournament: 2 });
  });

  it('finishing a friendly one bumps only tournamentHistory', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s, { rated: false });
    await appendEvents(s.deps)(s.ctx, { matchId: match.id, events: elevenThree, ...confirmed });
    expect(await stored(s, match.id)).toMatchObject({
      match: { status: 'finished' },
      league: undefined,
      tournament: 2,
    });
  });

  it('a batch that does not end it leaves tournamentHistory alone', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId: match.id,
      events: batch(1, points('A', 3)),
    });
    expect(r.ok).toBe(true);
    expect(await stored(s, match.id)).toMatchObject({ tournament: 1, match: { version: 1 } });
  });
});

describe('voidMatch (spec 4b §4.1)', () => {
  it('voids a rated finished match: kept, out of the leaderboard after a refresh, both histories bumped', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s, { outcome: played });
    must(await refreshRating(s.deps)(s.ctx, { leagueId: s.leagueId }));
    const before = must(await leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId }));
    expect(before.rows).toHaveLength(2);
    s.clock.advance(9);

    await commitVoid(s.deps, match.id, s.clock.now());

    expect(await stored(s, match.id)).toEqual({
      match: { ...match, status: 'voided', updatedAt: s.clock.now(), version: 2 },
      events: [],
      league: 2,
      tournament: 2,
    });
    must(await refreshRating(s.deps)(s.ctx, { leagueId: s.leagueId }));
    const after = must(await leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId }));
    expect(after).toMatchObject({ fresh: true, rows: [] });
    expect(must(await verifyMatches(s.deps)(s.ctx, { leagueId: s.leagueId })).ok).toBe(true);
  });

  it('voids a live match: its events stay, the rating watermark does not move', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    await appendEvents(s.deps)(s.ctx, { matchId: match.id, events: batch(1, points('A', 2)) });

    await commitVoid(s.deps, match.id, s.clock.now());

    const after = await stored(s, match.id);
    expect(after).toMatchObject({
      match: { status: 'voided', outcome: null },
      league: undefined,
      tournament: 2,
    });
    expect(after.events).toHaveLength(3);
    expect(must(await verifyMatches(s.deps)(s.ctx, { leagueId: s.leagueId })).ok).toBe(true);
  });

  it('a scorer appending to a voided match gets MATCH_NOT_LIVE, nothing written', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    await commitVoid(s.deps, match.id, s.clock.now());
    const before = await stored(s, match.id);
    const r = await appendEvents(s.deps)(s.ctx, {
      matchId: match.id,
      events: batch(1, points('A', 1)),
    });
    expect(r).toEqual({
      ok: false,
      error: appError('MATCH_NOT_LIVE', { matchId: match.id, status: 'voided' }),
    });
    expect(await stored(s, match.id)).toEqual(before);
  });

  it('refuses a match without a tournament link (a programming error)', async () => {
    const s = await leagueWithTwo();
    const matchId = await recordJ3(s);
    const voiding = s.deps.store.read(async (tx) => {
      const m = await tx.get('match', matchId);
      if (m === undefined) throw new Error('no match');
      return voidMatch(tx, ChangeSet.empty, m, s.clock.now());
    });
    await expect(voiding).rejects.toThrow(TypeError);
  });
});

describe('correctLinkedMatch (TR-11): the correction of matches.correctResult', () => {
  const correct = (
    s: Setup,
    matchId: string,
    outcome: MatchOutcome,
    reason: string | null = null,
  ) =>
    s.deps.store.read(async (tx) => {
      const m = await tx.get('match', matchId);
      if (m === undefined) throw new Error('no match');
      const confirmation = { by: ACTOR_ID, at: s.clock.now() };
      return correctLinkedMatch(tx, s.deps, ChangeSet.empty, {
        match: m,
        outcome,
        reason,
        confirmation,
        now: s.clock.now(),
      });
    });

  it('replaces the outcome of an after-the-fact match and bumps both histories', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s, { outcome: played });
    s.clock.advance(3);
    const r = await correct(s, match.id, reversed);
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.match).toMatchObject({ outcome: reversed, status: 'finished' });
    await s.deps.store.commit(r.value.changes);
    expect(await stored(s, match.id)).toMatchObject({
      match: { outcome: reversed, version: 2, confirmation: { at: s.clock.now() } },
      league: 2,
      tournament: 2,
    });
  });

  it('appends result.corrected to a finished live match', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    await appendEvents(s.deps)(s.ctx, { matchId: match.id, events: elevenThree, ...confirmed });
    const r = await correct(s, match.id, reversed, 'swapped');
    if (!r.ok) throw new Error(r.error.code);
    await s.deps.store.commit(r.value.changes);
    const after = await stored(s, match.id);
    expect(after.events.at(-1)?.event).toEqual({
      type: 'result.corrected',
      outcome: reversed,
      reason: 'swapped',
    });
    expect(after).toMatchObject({ match: { outcome: reversed }, league: 2, tournament: 3 });
  });

  it('a live-mode match needs a reason: VALIDATION_FAILED on reason', async () => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    await appendEvents(s.deps)(s.ctx, { matchId: match.id, events: elevenThree, ...confirmed });
    expect(await correct(s, match.id, reversed)).toEqual({
      ok: false,
      error: appError('VALIDATION_FAILED', { issues: [{ path: 'reason', issue: 'invalid_type' }] }),
    });
  });

  it.each([
    ['live', false],
    ['voided', true],
  ] as const)('refuses a %s match: MATCH_NOT_FINISHED', async (status, voided) => {
    const s = await leagueWithTwo();
    const match = await seed(s);
    if (voided) await commitVoid(s.deps, match.id, s.clock.now());
    expect(await correct(s, match.id, reversed, 'x')).toEqual({
      ok: false,
      error: appError('MATCH_NOT_FINISHED', { matchId: match.id, status }),
    });
  });
});

describe('several match changes in one change set: each watermark moves once', () => {
  const watermarks = (s: Setup) =>
    s.deps.store.read(async (tx) => ({
      league: (await tx.get('leagueHistory', s.leagueId))?.version,
      tournament: (await tx.get('tournamentHistory', T))?.version,
    }));
  const readMatch = async (tx: ReadTx, id: string) => {
    const m = await tx.get('match', id);
    if (m === undefined) throw new Error('no match');
    return m;
  };
  const commitBuilt = async (s: Setup, build: (tx: ReadTx) => Promise<ChangeSet>) => {
    const changes = await s.deps.store.read(build);
    expect(await s.deps.store.commit(changes)).toEqual({ ok: true, value: undefined });
  };

  it('two voidMatch calls of one tournament and league: one commit, each watermark moved by 1', async () => {
    const s = await leagueWithTwo();
    const [x, y] = [await seed(s, { outcome: played }), await seed(s, { outcome: played })];
    const before = await watermarks(s);
    await commitBuilt(s, async (tx) => {
      const once = await voidMatch(tx, ChangeSet.empty, await readMatch(tx, x.id), s.clock.now());
      return voidMatch(tx, once, await readMatch(tx, y.id), s.clock.now());
    });
    expect(await watermarks(s)).toEqual({
      league: (before.league ?? 0) + 1,
      tournament: (before.tournament ?? 0) + 1,
    });
    expect((await stored(s, y.id)).match?.status).toBe('voided');
  });

  it('correctLinkedMatch and voidMatch in one set: one commit, each watermark moved by 1', async () => {
    const s = await leagueWithTwo();
    const [x, y] = [await seed(s, { outcome: played }), await seed(s, { outcome: played })];
    const before = await watermarks(s);
    await commitBuilt(s, async (tx) => {
      const corrected = await correctLinkedMatch(tx, s.deps, ChangeSet.empty, {
        match: await readMatch(tx, x.id),
        outcome: reversed,
        reason: null,
        confirmation: { by: ACTOR_ID, at: s.clock.now() },
        now: s.clock.now(),
      });
      if (!corrected.ok) throw new Error(corrected.error.code);
      return voidMatch(tx, corrected.value.changes, await readMatch(tx, y.id), s.clock.now());
    });
    expect(await watermarks(s)).toEqual({
      league: (before.league ?? 0) + 1,
      tournament: (before.tournament ?? 0) + 1,
    });
  });

  it('a bump of both watermarks, then voidMatch: one commit, each moved by 1', async () => {
    const s = await leagueWithTwo();
    const x = await seed(s, { outcome: played });
    const before = await watermarks(s);
    await commitBuilt(s, async (tx) => {
      const bumped = await bumpTournamentHistory(
        tx,
        await bumpHistory(tx, ChangeSet.empty, s.leagueId, s.clock.now()),
        T,
        s.clock.now(),
      );
      return voidMatch(tx, bumped, await readMatch(tx, x.id), s.clock.now());
    });
    expect(await watermarks(s)).toEqual({
      league: (before.league ?? 0) + 1,
      tournament: (before.tournament ?? 0) + 1,
    });
  });

  it('an expect of the tournament watermark before voidMatch still commits', async () => {
    const s = await leagueWithTwo();
    const x = await seed(s, { outcome: played });
    const before = await watermarks(s);
    await commitBuilt(s, async (tx) => {
      const history = await tx.get('tournamentHistory', T);
      if (history === undefined) throw new Error('no history');
      const checked = ChangeSet.empty.expect('tournamentHistory', T, history.version);
      return voidMatch(tx, checked, await readMatch(tx, x.id), s.clock.now());
    });
    expect((await watermarks(s)).tournament).toBe((before.tournament ?? 0) + 1);
  });
});

function must<T>(r: { ok: true; value: T } | { ok: false; error: { code: string } }): T {
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}
