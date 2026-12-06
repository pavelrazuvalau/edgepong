import { describe, expect, it } from 'vitest';
import { appError } from '../../shared/app-core-error.js';
import { ChangeSet } from '../../shared/change-set.js';
import type { TournamentId } from '../../shared/ids.js';
import { commitVoid, seedLinkedMatch } from '../../testing/linked-matches.js';
import { BO1, leagueWithTwo, OPPONENT_ID } from '../../testing/match-fixtures.js';
import { ACTOR_ID } from '../../testing/use-case-setup.js';
import { correctResult } from './correct-result.command.js';
import { deleteMatch } from './delete-match.command.js';
import { setRated } from './set-rated.command.js';

type Setup = Awaited<ReturnType<typeof leagueWithTwo>>;

const T = '00000000-0009-7000-8000-00000000000a' as TournamentId;
const played = { kind: 'played', winner: 'A', games: [[11, 3]] } as const;
const confirmation = { confirmed: true } as const;

const COMMANDS = {
  correctResult: (s: Setup, matchId: string) =>
    correctResult(s.deps)(s.ctx, { matchId, outcome: played, reason: 'r', confirmation }),
  // An outcome the rules reject: the managed-match guard answers before the outcome is judged.
  correctResultInvalid: (s: Setup, matchId: string) =>
    correctResult(s.deps)(s.ctx, {
      matchId,
      outcome: { kind: 'played', winner: 'A', games: [[11, 10]] },
      reason: 'r',
      confirmation,
    }),
  delete: (s: Setup, matchId: string) => deleteMatch(s.deps)(s.ctx, { matchId }),
  setRated: (s: Setup, matchId: string) => setRated(s.deps)(s.ctx, { matchId, rated: false }),
} as const;

const KINDS = ['finished', 'live', 'voided'] as const;

async function linked(s: Setup, kind: (typeof KINDS)[number]) {
  const match = await seedLinkedMatch(s.deps, {
    leagueId: s.leagueId,
    a: ACTOR_ID,
    b: OPPONENT_ID,
    rules: BO1,
    rated: true,
    link: { tournamentId: T, fixtureId: 'ko-1' },
    now: s.clock.now(),
    ...(kind === 'live' ? {} : { outcome: played }),
  });
  if (kind === 'voided') await commitVoid(s.deps, match.id, s.clock.now());
  return match.id;
}

const snapshot = (s: Setup) =>
  s.deps.store.read(async (tx) => ({
    matches: await tx.all('match'),
    events: await tx.all('matchEvent'),
    league: await tx.all('leagueHistory'),
    tournament: await tx.all('tournamentHistory'),
  }));

describe('4a match commands on a tournament-linked match (spec 4b §5.2, TR-11)', () => {
  for (const [name, run] of Object.entries(COMMANDS)) {
    it.each(KINDS)(
      `${name} on a %s linked match → MATCH_MANAGED_BY_TOURNAMENT, nothing written`,
      async (kind) => {
        const s = await leagueWithTwo();
        const matchId = await linked(s, kind);
        const before = await snapshot(s);
        expect(await run(s, matchId)).toEqual({
          ok: false,
          error: appError('MATCH_MANAGED_BY_TOURNAMENT', { matchId, tournamentId: T }),
        });
        expect(await snapshot(s)).toEqual(before);
      },
    );
  }

  it('a deleted linked match is still MATCH_DELETED', async () => {
    const s = await leagueWithTwo();
    const matchId = await linked(s, 'finished');
    const stored = await s.deps.store.read((tx) => tx.get('match', matchId));
    if (stored === undefined) throw new Error('no match');
    const { version, ...fields } = stored;
    await s.deps.store.commit(ChangeSet.empty.put('match', { ...fields, deletedAt: 1 }, version));
    expect(await COMMANDS.delete(s, matchId)).toEqual({
      ok: false,
      error: appError('MATCH_DELETED', { matchId }),
    });
  });
});
