import type { Side } from '@edgepong/domain';
import { isRatable, type GameScore } from '@edgepong/domain/scoring';
import type { SummaryInput } from '../../../entities/match';

/** Where a player stands at the table as the summary shows it. */
export type Position = 'left' | 'right';

/** One game as a chip, in table order. `partial`: the game in play when the match was abandoned. */
export type ChipFact = {
  readonly left: number;
  readonly right: number;
  /** Taken by the match winner (never for a partial game). */
  readonly won: boolean;
  readonly partial: boolean;
};

export type EndReason = 'retired' | 'walkover' | 'disqualified' | 'other';

/** What the summary shows, positional (spec §7.3: the score reads "1 : 3" when the right player wins). */
export interface SummaryFacts {
  readonly sides: Readonly<Record<Position, Side>>;
  readonly names: Readonly<Record<Position, string>>;
  readonly winner: Position | null;
  readonly games: readonly ChipFact[];
  /** Games won, as the last chip leaves it. */
  readonly score: Readonly<Record<Position, number>>;
  /** Why an abandoned match ended; null when it was played out. */
  readonly reason: EndReason | null;
  /** The match was started as rated (false: a friendly). */
  readonly rated: boolean;
  /** The match moves ratings: rated, and played to the end (ADR-0008); only then is there an Elo beat. */
  readonly elo: boolean;
}

const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

export function summaryFacts(
  input: Pick<SummaryInput, 'names' | 'leftSide' | 'final' | 'rated'>,
): SummaryFacts {
  const { final } = input;
  const sides = { left: input.leftSide, right: other(input.leftSide) };
  const winner =
    final.winner === null
      ? null
      : final.winner === sides.left
        ? ('left' as const)
        : ('right' as const);
  const played: readonly GameScore[] = final.games;
  // The game in play counts as a (partial) chip once a point was scored in it, as the domain's outcome keeps it.
  const stopped = final.status === 'abandoned' && final.current[0] + final.current[1] > 0;
  const toChip = (game: GameScore, partial: boolean): ChipFact => {
    const left = sides.left === 'A' ? game[0] : game[1];
    const right = sides.left === 'A' ? game[1] : game[0];
    const takenBy: Position = left > right ? 'left' : 'right';
    return { left, right, won: !partial && winner !== null && takenBy === winner, partial };
  };
  const games = [
    ...played.map((g) => toChip(g, false)),
    ...(stopped ? [toChip(final.current, true)] : []),
  ];
  const facts = {
    sides,
    names: { left: input.names[sides.left], right: input.names[sides.right] },
    winner,
    games,
    rated: input.rated,
    reason: final.status === 'finished' ? null : endReason(final.outcome?.kind),
    elo: input.rated && final.status === 'finished' && isRatable(final.outcome),
  } satisfies Omit<SummaryFacts, 'score'>;
  return { ...facts, score: scoreAfter({ games }, games.length) };
}

/** An abandoned match carries retired / walkover / disqualified; reason `other` carries no outcome. */
function endReason(kind: 'played' | EndReason | undefined): EndReason {
  return kind === undefined || kind === 'played' ? 'other' : kind;
}

/** Games won by each position among the first `revealed` chips (a partial game counts for nobody). */
export function scoreAfter(
  facts: Pick<SummaryFacts, 'games'>,
  revealed: number,
): Record<Position, number> {
  const score = { left: 0, right: 0 };
  for (const game of facts.games.slice(0, revealed)) {
    if (game.partial) continue;
    score[game.left > game.right ? 'left' : 'right'] += 1;
  }
  return score;
}
