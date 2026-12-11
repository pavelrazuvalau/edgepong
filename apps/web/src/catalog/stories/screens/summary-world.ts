import { appError, createAppCore, type AppCoreError, type Ctx } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import type { ScoreEvent } from '@edgepong/contracts';
import { err, ok, type PlayerId, type Result } from '@edgepong/domain';
import { foldMatch } from '@edgepong/domain/scoring';
import type { SummaryInput } from '../../../entities/match';
import { noopLogger, uuidV7Ids, type CoreServices } from '../../../shared/api/core';
import { seededRandom } from '../../../shared/lib/random';
import { BO3 } from './fake-scorer-session';

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };
const points = (side: 'A' | 'B', n: number): ScoreEvent[] =>
  Array.from({ length: n }, () => ({ type: 'point.won', side }));
/** Anna 11:8, then 10:7 in game 2; the held event is Anna's next point (the match). */
const STORED: ScoreEvent[] = [
  ...points('B', 8),
  ...points('A', 11),
  ...points('B', 7),
  ...points('A', 10),
];
const DECISIVE: ScoreEvent = { type: 'point.won', side: 'A' };

function must<T>(r: Result<T, AppCoreError>): T {
  if (!r.ok) throw new Error(`catalog: ${r.error.code}`);
  return r.value;
}

export type SummaryWorld = CoreServices & { input: SummaryInput };

/**
 * A real in-memory core with Anna and Igor in a league and a live best-of-three one point from Anna's win, held
 * on the summary (the flow stories): Confirm stores the point with the MT-7 confirmation, so the Elo beat reads
 * the real rating projection. `fail`: Confirm is refused instead (the error path). `onConfirm` counts the calls.
 */
export async function summaryWorld(fail: boolean, onConfirm: () => void): Promise<SummaryWorld> {
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(5), clock);
  const core = createAppCore({ store: createInMemoryStore(), clock, ids, logger: noopLogger });
  const anna = { displayName: 'Anna', color: '#aa3344', initials: 'A' };
  const me = must(await core.profile.setUp(BEFORE_PROFILE, anna));
  const ctx: Ctx = { actor: me.actor as PlayerId };
  const igor = must(
    await core.players.create(ctx, { displayName: 'Igor', color: '#3355aa', initials: 'I' }),
  );
  const league = must(await core.leagues.create(ctx, { name: 'Office', defaultRules: BO3 }));
  must(await core.leagues.addMember(ctx, { leagueId: league.id, playerId: igor.id }));
  const start = { leagueId: league.id, a: me.actor, b: igor.id, firstServer: 'A', leftSide: 'A' };
  const match = must(await core.matches.start(ctx, start));
  const events = STORED.map((event) => ({ eventId: ids.next(), event }));
  must(await core.matches.appendEvents(ctx, { matchId: match.id, events }));
  const folded = foldMatch(BO3, [
    { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ...STORED,
    DECISIVE,
  ]);
  if (!folded.ok || folded.value.status !== 'finished') throw new Error('catalog: not finished');
  const decisive = { eventId: ids.next(), event: DECISIVE };
  const confirm = async (): Promise<Result<{ matchId: string }, AppCoreError>> => {
    onConfirm();
    if (fail) return err(appError('CONCURRENT_MODIFICATION', { conflicts: [] }));
    const r = await core.matches.appendEvents(ctx, {
      matchId: match.id,
      events: [decisive],
      confirmation: { confirmed: true },
    });
    return r.ok ? ok({ matchId: match.id }) : err(r.error);
  };
  const input: SummaryInput = {
    names: { A: 'Anna', B: 'Igor' },
    leftSide: 'A',
    final: folded.value,
    rated: true,
    leagueId: league.id,
    players: { A: me.actor, B: igor.id },
    confirm,
    back: () => undefined,
  };
  return { core, ctx, ids, input };
}
