import type { AppCore, Ctx } from '@edgepong/app-core';
import type { SummaryFacts } from './summary-facts';
import type { EloLine, EloPair } from './summary-frame';

/**
 * Both players' rating change for the saved match, read from the rating projection (RT-3; the client computes no
 * rating). Null when either history has no entry for the match (the ratings are not fresh yet) or the read is
 * refused (reported with `reportError`): the summary then goes on to the final actions without the Elo beat.
 */
export async function readElo(
  core: AppCore,
  ctx: Ctx,
  at: { leagueId: string; players: { A: string; B: string }; matchId: string },
  facts: Pick<SummaryFacts, 'sides'>,
): Promise<EloPair | null> {
  const line = async (playerId: string): Promise<EloLine | null> => {
    const history = await core.rating.playerHistory(ctx, { leagueId: at.leagueId, playerId });
    if (!history.ok) {
      // A refusal here is a bug or a removed league, not "not fresh yet": report it like a throw.
      reportError(new Error(`rating.playerHistory refused: ${history.error.code}`));
      return null;
    }
    const entry = history.value.entries.find((e) => e.matchId === at.matchId);
    return entry === undefined
      ? null
      : { before: entry.before, after: entry.after, delta: entry.delta };
  };
  const [left, right] = await Promise.all([
    line(at.players[facts.sides.left]),
    line(at.players[facts.sides.right]),
  ]);
  return left === null || right === null ? null : { left, right };
}
