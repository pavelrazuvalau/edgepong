import type { SummaryInput } from '../../../entities/match';
import { useSummaryFlow } from '../model/use-summary-flow';
import { SummaryView } from './summary-view';

export type MatchSummaryProps = {
  input: SummaryInput;
  /** Same players and format → sides & serve. */
  onPlayAgain: () => void;
  onBackToLeague: () => void;
};

/**
 * The match summary as the confirmation screen (spec §7.3, MT-7): the story, then Confirm result / Back to
 * scoring; nothing is stored before Confirm. Then the saving loader, the Elo change read from the rating
 * projection (RT-3) and the final actions. Needs a CoreProvider (the Elo read).
 */
export function MatchSummary({ input, onPlayAgain, onBackToLeague }: MatchSummaryProps) {
  const { facts, frame, on, shot } = useSummaryFlow(input, { onPlayAgain, onBackToLeague });
  return <SummaryView facts={facts} frame={frame} on={on} shot={shot} />;
}
