import { createAppCore, type AppCore, type Ctx } from '@edgepong/app-core';
import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import type { MatchView } from '@edgepong/contracts';
import type { PlayerId } from '@edgepong/domain';
import type { MatchRules } from '@edgepong/domain/scoring';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, vi } from 'vitest';
import type { SummaryInput } from '../entities/match';
import { CoreProvider, noopLogger, uuidV7Ids } from '../shared/api/core';
import { seededRandom } from '../shared/lib/random';
import { MotionProvider } from '../shared/ui/motion';
import { ScorerScreen } from '../widgets/scorer';
import { BO3 } from './live-state';

const BEFORE_PROFILE: Ctx = { actor: '00000000-0000-7000-8000-000000000000' as PlayerId };

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

/**
 * "me" (Ann) and Bob in a league, a live match under `rules` (default best of three) started with Ann serving from
 * the left; the scorer on it, over the in-memory core. `motion`: under a MotionProvider, so sheets animate.
 */
export async function scorer(rules: MatchRules = BO3, { motion = false } = {}) {
  const store = createInMemoryStore();
  const clock = { now: () => 1_767_225_600_000 };
  const ids = uuidV7Ids(seededRandom(7), clock);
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
  const match = must(
    await core.matches.start(ctx, {
      leagueId: league.id,
      a: me.actor,
      b: bob.id,
      rules,
      firstServer: 'A',
      leftSide: 'A',
    }),
  );
  const append = vi.spyOn(core.matches, 'appendEvents');
  const onFinished = vi.fn<(summary: SummaryInput) => void>();
  const screenOf = (
    <ScorerScreen matchId={match.id} names={{ A: 'Ann', B: 'Bob' }} onFinished={onFinished} />
  );
  render(
    <CoreProvider core={core} ctx={ctx} ids={ids}>
      {motion ? <MotionProvider>{screenOf}</MotionProvider> : screenOf}
    </CoreProvider>,
  );
  await screen.findByRole('button', { name: 'Point to Ann' });
  const stored = async (): Promise<MatchView> =>
    must(await core.matches.get(ctx, { matchId: match.id }));
  return { onFinished, append, stored, leagueId: league.id, a: me.actor, b: bob.id };
}

export const half = (name: string) => screen.getByRole('button', { name: `Point to ${name}` });

export const tap = (name: string, times = 1) => {
  for (let i = 0; i < times; i += 1) fireEvent.click(half(name));
};

/** The halves' players in table order, left end first. */
export const halves = () =>
  screen
    .getAllByRole('button', { name: /^Point to/ })
    .map((b) => b.getAttribute('aria-label')?.replace('Point to ', ''));

/** Waits until the stored game in play is `score`. */
export const storedIs = async (s: Awaited<ReturnType<typeof scorer>>, score: [number, number]) =>
  waitFor(async () => expect((await s.stored()).state?.current).toEqual(score));

export async function openSheet(name: 'Referee' | 'Edit', title: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  return within(await screen.findByRole('dialog', { name: title }));
}
