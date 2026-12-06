import { seededRandom, type MatchId, type PlayerId } from '@edgepong/domain';
import { describe, test } from 'vitest';
import { addMember, createLeague } from '../leagues/index.js';
import { ChangeSet, type RecordDraft } from '../shared/change-set.js';
import type { LeagueId } from '../shared/ids.js';
import { J3_OUTCOME } from '../testing/match-fixtures.js';
import { ACTOR_ID, seedPlayer, setup } from '../testing/use-case-setup.js';
import { refreshRating } from './commands/refresh-rating.command.js';
import { leaderboard } from './queries/leaderboard.query.js';

const PLAYERS = 50;
const MATCHES = 10_000;
/** Matches per change set: the in-memory store checks uniqueness per put, so a few large sets seed fastest. */
const CHUNK = 2_000;

const ITTF_BO5 = {
  gamesToWin: 3,
  pointsPerGame: 11,
  winBy: 2,
  servesPerTurn: 2,
  deuceServesPerTurn: 1,
  swapEndsInDecider: true,
} as const;

/**
 * A league of `PLAYERS` members with `MATCHES` rated after-the-fact results between random pairs, written
 * straight to the in-memory store (the commands would take minutes here); never refreshed: stale.
 */
async function seeded() {
  const s = setup();
  const random = seededRandom('recompute-10k');
  const players: PlayerId[] = [await seedPlayer(s.deps, 1, ACTOR_ID)];
  for (let n = 2; n <= PLAYERS; n += 1) players.push(await seedPlayer(s.deps, n));
  const league = await createLeague(s.deps)(s.ctx, { name: 'Bench' });
  if (!league.ok) throw new Error('createLeague failed');
  const leagueId = league.value.value.id as LeagueId;
  for (const playerId of players.slice(1)) {
    if (!(await addMember(s.deps)(s.ctx, { leagueId, playerId })).ok) throw new Error('addMember');
  }
  const now = s.clock.now();
  for (let from = 0; from < MATCHES; from += CHUNK) {
    let changes = ChangeSet.empty;
    for (let i = from; i < from + CHUNK; i += 1) {
      const a = random.nextInt(PLAYERS);
      const b = (a + 1 + random.nextInt(PLAYERS - 1)) % PLAYERS;
      const winner = random.nextInt(2) === 0 ? 'A' : 'B';
      // Entered out of play order, as late results are.
      const playedAt = now - random.nextInt(365 * 86_400_000);
      const match: RecordDraft<'match'> = {
        id: s.deps.ids.next() as MatchId,
        leagueId,
        a: players[a] as PlayerId,
        b: players[b] as PlayerId,
        players: [players[a] as PlayerId, players[b] as PlayerId],
        rules: ITTF_BO5,
        rated: true,
        mode: 'after-the-fact',
        status: 'finished',
        outcome: { ...J3_OUTCOME, winner },
        playedAt,
        endedAt: playedAt,
        confirmation: { by: ACTOR_ID, at: now },
        deletedAt: null,
        tournament: null,
        createdAt: now,
        updatedAt: now,
      };
      changes = changes.put('match', match, null);
    }
    if (from === 0) {
      changes = changes.put(
        'leagueHistory',
        { id: leagueId, createdAt: now, updatedAt: now },
        null,
      );
    }
    if (!(await s.deps.store.commit(changes)).ok) throw new Error('seeding commit failed');
  }
  return { ...s, leagueId };
}

// Informational (spec 4a §5.3, PRD §5: a 10,000-match recompute < 1000 ms); `pnpm --filter @edgepong/app-core bench`.
describe('rating projection, 10,000 rated matches, 50 players, in-memory store', () => {
  test('a stale leaderboard read (full recompute in memory)', async ({ bench }) => {
    const s = await seeded();
    await bench('rating.leaderboard (stale)', async () => {
      const r = await leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId });
      if (!r.ok || r.value.fresh) throw new Error('expected a stale leaderboard');
    }).run();
  });

  test('rating.refresh({ full: true }) and a fresh leaderboard read', async ({ bench }) => {
    const s = await seeded();
    await bench('rating.refresh (full)', async () => {
      const r = await refreshRating(s.deps)(s.ctx, { leagueId: s.leagueId, full: true });
      if (!r.ok) throw new Error(`refresh failed: ${r.error.code}`);
    }).run();
    await bench('rating.leaderboard (fresh)', async () => {
      const r = await leaderboard(s.deps)(s.ctx, { leagueId: s.leagueId });
      if (!r.ok || !r.value.fresh) throw new Error('expected a fresh leaderboard');
    }).run();
  });
});
