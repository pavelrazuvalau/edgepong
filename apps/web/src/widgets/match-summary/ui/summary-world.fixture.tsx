import {
  createAppCore,
  type AppCore,
  type AppCoreError,
  type Ctx,
  type Store,
} from '@edgepong/app-core';
import type { ScoreEvent } from '@edgepong/contracts';
import { err, type PlayerId, type Result } from '@edgepong/domain';
import { foldMatch } from '@edgepong/domain/scoring';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import type { SummaryInput } from '../../../entities/match';
import { CoreProvider, noopLogger, uuidV7Ids } from '../../../shared/api/core';
import { seededRandom } from '../../../shared/lib/random';
import { BO3, points } from '../../../test-utils/live-state';
import { MatchSummary } from './match-summary';

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

/** Ann won game 1 11:0 and leads game 2 10:0; the held event is Ann's next point (the match). */
const STORED: ScoreEvent[] = [...points('A', 11), ...points('A', 10)];
const DECISIVE: ScoreEvent = { type: 'point.won', side: 'A' };

export type WorldOptions = {
  rated?: boolean;
  leftSide?: 'A' | 'B';
  /** Replaces the real confirm (which stores the held point with the MT-7 confirmation; given to call it). */
  confirm?: (
    real: () => Promise<Result<{ matchId: string }, AppCoreError>>,
  ) => Promise<Result<{ matchId: string }, AppCoreError>>;
};

/**
 * Ann and Bob in a league, a live best-of-three one point from Ann's win, held on the summary: the in-memory core
 * the app uses (the spec passes the in-memory store, which only specs and the catalog may import), so the Elo the
 * summary shows comes from the real rating projection.
 */
/** Ann ("me") and Bob in a league; a live best-of-three between them, stored up to one point from Ann's win. */
async function oneFromWin(store: Store, rated: boolean) {
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(11), clock);
  const core: AppCore = createAppCore({ store, clock, ids, logger: noopLogger });
  const me = must(
    await core.profile.setUp(BEFORE_PROFILE, {
      displayName: 'Ann',
      color: '#aa3344',
      initials: 'A',
    }),
  );
  const ctx: Ctx = { actor: me.actor as PlayerId };
  const bob = must(
    await core.players.create(ctx, { displayName: 'Bob', color: '#3355aa', initials: 'B' }),
  );
  const league = must(await core.leagues.create(ctx, { name: 'Office', defaultRules: BO3 }));
  must(await core.leagues.addMember(ctx, { leagueId: league.id, playerId: bob.id }));
  const start = { leagueId: league.id, a: me.actor, b: bob.id, rated };
  const match = must(await core.matches.start(ctx, { ...start, firstServer: 'A', leftSide: 'A' }));
  must(
    await core.matches.appendEvents(ctx, {
      matchId: match.id,
      events: STORED.map((event) => ({ eventId: ids.next(), event })),
    }),
  );
  return {
    core,
    ctx,
    ids,
    leagueId: league.id,
    players: { A: me.actor, B: bob.id },
    matchId: match.id,
  };
}

export async function summaryWorld(store: Store, options: WorldOptions = {}) {
  const { core, ctx, ids, leagueId, players, matchId } = await oneFromWin(
    store,
    options.rated ?? true,
  );
  const folded = foldMatch(BO3, [
    { type: 'match.started', firstServer: 'A', sides: { left: 'A' } },
    ...STORED,
    DECISIVE,
  ]);
  if (!folded.ok || folded.value.status !== 'finished') throw new Error('world: not finished');
  const decisiveId = ids.next();
  const realConfirm = async (): Promise<Result<{ matchId: string }, AppCoreError>> => {
    const r = await core.matches.appendEvents(ctx, {
      matchId,
      events: [{ eventId: decisiveId, event: DECISIVE }],
      confirmation: { confirmed: true },
    });
    return r.ok ? { ok: true, value: { matchId } } : err(r.error);
  };
  const replaced = options.confirm;
  const confirm = vi.fn(replaced ? () => replaced(realConfirm) : realConfirm);
  const back = vi.fn();
  const input: SummaryInput = {
    names: { A: 'Ann', B: 'Bob' },
    leftSide: options.leftSide ?? 'A',
    final: folded.value,
    rated: options.rated ?? true,
    leagueId,
    players,
    confirm,
    back,
  };
  const history = async (playerId: string) =>
    must(await core.rating.playerHistory(ctx, { leagueId, playerId }));
  return { core, ctx, ids, input, confirm, back, history, matchId };
}

export type World = Awaited<ReturnType<typeof summaryWorld>>;

export function renderSummary(world: World) {
  const onPlayAgain = vi.fn();
  const onBackToLeague = vi.fn();
  const tree = (input: SummaryInput) => (
    <CoreProvider core={world.core} ctx={world.ctx} ids={world.ids}>
      <MatchSummary input={input} onPlayAgain={onPlayAgain} onBackToLeague={onBackToLeague} />
    </CoreProvider>
  );
  const view = render(tree(world.input));
  /** Renders again with another input object (a parent re-render). */
  const rerenderWith = (input: SummaryInput) => view.rerender(tree(input));
  return { ...view, rerenderWith, onPlayAgain, onBackToLeague };
}
