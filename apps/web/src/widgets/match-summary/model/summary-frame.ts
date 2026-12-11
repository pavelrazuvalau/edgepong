import type { SaveFailure } from '../../../entities/match';
import type { Position, SummaryFacts } from './summary-facts';
import { ELO_STEPS } from './summary-sequence';

/** story → decision → saving → elo → final (an unrated match, or no rating entry: saving → final). */
export type SummaryPhase = 'story' | 'decision' | 'saving' | 'elo' | 'final';

export type EloLine = { readonly before: number; readonly after: number; readonly delta: number };
export type EloPair = Readonly<Record<Position, EloLine>>;

/** Everything the summary shows at one moment; a beat moves one field, a skip jumps to the phase's final frame. */
export interface SummaryFrame {
  readonly phase: SummaryPhase;
  /** Game chips shown so far (the score ticks with them). */
  readonly revealed: number;
  /** The winner's name has grown. */
  readonly marked: boolean;
  /** The underline is drawn under the winner and the loser is dimmed. */
  readonly underlined: boolean;
  /** Rating before → after, read from the rating projection after the save; null before it or when missing. */
  readonly elo: EloPair | null;
  readonly eloShown: boolean;
  /** The Δ shows `eloStep / ELO_STEPS` of its value. */
  readonly eloStep: number;
  /** "from → to" is shown. */
  readonly eloSettled: boolean;
  /** A save that failed (shown in place, with the decision buttons). */
  readonly error: SaveFailure | null;
  /** The saved match's rating change could not be read (a refused read, or a throw); the final frame says so. */
  readonly eloFailed: boolean;
  /** The save succeeded: the saving ball pops away before the next phase. */
  readonly saved: boolean;
  /** How the story's and the Elo beat's sequences ended (null while they run or never ran); a tap makes 'skipped'. */
  readonly storyEnd: SequenceEnd | null;
  readonly eloEnd: SequenceEnd | null;
}

export type SequenceEnd = 'done' | 'skipped';

/** The final frame of `phase` (what reduced motion and a skip show); `story` is its first frame instead. */
export function frameAt(
  facts: SummaryFacts,
  phase: SummaryPhase,
  elo: EloPair | null = null,
): SummaryFrame {
  const told = phase !== 'story';
  const winner = told && facts.winner !== null;
  const rated = (phase === 'elo' || phase === 'final') && elo !== null;
  return {
    phase,
    revealed: told ? facts.games.length : 0,
    marked: winner,
    underlined: winner,
    elo: rated ? elo : null,
    eloShown: rated,
    eloStep: rated ? ELO_STEPS : 0,
    eloSettled: rated,
    error: null,
    eloFailed: false,
    saved: phase === 'elo' || phase === 'final',
    storyEnd: null,
    eloEnd: null,
  };
}
