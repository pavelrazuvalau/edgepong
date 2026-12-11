import type { AppCore, Ctx } from '@edgepong/app-core';
import type { PlayerId } from '@edgepong/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readElo } from './read-elo';

const ctx: Ctx = { actor: 'me' as PlayerId };
const at = { leagueId: 'l', players: { A: 'pa', B: 'pb' }, matchId: 'm' };
const sides = { sides: { left: 'A', right: 'B' } } as const;

function coreAnswering(answer: unknown): AppCore {
  return { rating: { playerHistory: () => Promise.resolve(answer) } } as unknown as AppCore;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readElo', () => {
  it('reports a refused history read and says it failed (not "not fresh yet")', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const error = { code: 'LEAGUE_NOT_FOUND', details: { leagueId: 'l' } };
    expect(await readElo(coreAnswering({ ok: false, error }), ctx, at, sides)).toBe('failed');
    // one report per refused read (both players' histories)
    expect(report).toHaveBeenCalledTimes(2);
    expect(String(report.mock.calls[0]?.[0])).toContain('LEAGUE_NOT_FOUND');
  });

  it('a missing entry gives no Elo and reports nothing (the ratings are not fresh yet)', async () => {
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const empty = { ok: true, value: { fresh: false, entries: [] } };
    expect(await readElo(coreAnswering(empty), ctx, at, sides)).toBe('missing');
    expect(report).not.toHaveBeenCalled();
  });
});
