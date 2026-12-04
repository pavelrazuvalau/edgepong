import { expect } from 'vitest';
import type { Ctx } from '../shared/ctx.js';
import {
  must,
  newLeague,
  newPlayer,
  openCore,
  setUpMe,
  type Harness,
  type MakeStore,
} from './journey-harness.js';
import { recordJ3 } from './journey-results.js';

/** Every page of `input`, `limit` 2, following `next` until it is null; returns the match ids in order. */
async function allPages(h: Harness, ctx: Ctx, input: object, before?: string): Promise<string[]> {
  const ids: string[] = [];
  let cursor = before ?? null;
  do {
    const page = must(
      await h.core.matches.list(ctx, {
        ...input,
        limit: 2,
        ...(cursor === null ? {} : { before: cursor }),
      }),
      'matches.list',
    );
    ids.push(...page.matches.map((m) => m.id));
    cursor = page.next;
  } while (cursor !== null);
  return ids;
}

/**
 * MT-5 paging over more than one page, through every store: matches with equal `playedAt` keep one order (id
 * desc), and a cursor match deleted between two pages keeps its place.
 */
export async function journeyPaging(makeStore: MakeStore): Promise<void> {
  const h = await openCore(makeStore);
  const ctx = await setUpMe(h);
  const bob = await newPlayer(h, ctx, 'Bob');
  const leagueId = await newLeague(h, ctx, 'Office', [bob]);
  const ids: string[] = [];
  for (const playedAt of [1000, 2000, 2000, 2000, 3000]) {
    ids.push(await recordJ3(h, ctx, { leagueId, a: ctx.actor, b: bob, playedAt }));
  }
  const [m1000, a2000, b2000, c2000, m3000] = ids as [string, string, string, string, string];
  // Newest first; equal playedAt by id desc (SequentialIds: a later match has a larger id).
  const newestFirst = [m3000, c2000, b2000, a2000, m1000];

  expect(await allPages(h, ctx, { leagueId })).toEqual(newestFirst);
  expect(await allPages(h, ctx, { playerId: bob })).toEqual(newestFirst);

  const first = must(await h.core.matches.list(ctx, { leagueId, limit: 2 }), 'matches.list');
  expect(first.next).toBe(c2000);
  must(await h.core.matches.delete(ctx, { matchId: c2000 }), 'matches.delete');
  expect(await allPages(h, ctx, { leagueId }, c2000)).toEqual([b2000, a2000, m1000]);
}
