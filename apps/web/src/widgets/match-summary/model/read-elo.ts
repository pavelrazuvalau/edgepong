import type { AppCore, Ctx } from '@edgepong/app-core';
import type { SummaryFacts } from './summary-facts';
import type { EloLine, EloPair } from './summary-frame';

/** The rating change read for the saved match: both lines, `missing` (not fresh yet) or `failed` (refused). */
export type EloRead = EloPair | 'missing' | 'failed';

/**
 * Both players' rating change for the saved match, read from the rating projection (RT-3; the client computes no
 * rating). `missing` when either history has no entry for the match (the ratings are not fresh yet: the league
 * table shows them later); `failed` when a read is refused (reported with `reportError`: a bug or a removed league,
 * so the league table will not show them either). A throw rejects.
 */
export async function readElo(
  core: AppCore,
  ctx: Ctx,
  at: { leagueId: string; players: { A: string; B: string }; matchId: string },
  facts: Pick<SummaryFacts, 'sides'>,
): Promise<EloRead> {
  const line = async (playerId: string): Promise<EloLine | 'missing' | 'failed'> => {
    const history = await core.rating.playerHistory(ctx, { leagueId: at.leagueId, playerId });
    if (!history.ok) {
      reportError(new Error(`rating.playerHistory refused: ${history.error.code}`));
      return 'failed';
    }
    const entry = history.value.entries.find((e) => e.matchId === at.matchId);
    return entry === undefined
      ? 'missing'
      : { before: entry.before, after: entry.after, delta: entry.delta };
  };
  const [left, right] = await Promise.all([
    line(at.players[facts.sides.left]),
    line(at.players[facts.sides.right]),
  ]);
  if (left === 'failed' || right === 'failed') return 'failed';
  if (left === 'missing' || right === 'missing') return 'missing';
  return { left, right };
}
