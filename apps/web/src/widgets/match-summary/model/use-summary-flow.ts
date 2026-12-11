import { useMemo, useRef, useState, type RefObject } from 'react';
import type { SummaryInput } from '../../../entities/match';
import { useReducedMotion } from '../../../shared/ui/motion';
import { summaryFacts, type SummaryFacts } from './summary-facts';
import { frameAt, type SummaryFrame } from './summary-frame';
import { useSummaryBeats, type ShotHandle } from './use-summary-beats';
import { useSummarySave } from './use-summary-save';

export type { ShotHandle } from './use-summary-beats';

export type SummaryHandlers = {
  onConfirm: () => void;
  onBack: () => void;
  onPlayAgain: () => void;
  onBackToLeague: () => void;
  /** A tap on the screen: skips the story to the decision, or the Elo beat to the final actions; never confirms. */
  onSkip: () => void;
};

export type SummaryFlow = {
  facts: SummaryFacts;
  frame: SummaryFrame;
  on: SummaryHandlers;
  shot: RefObject<ShotHandle | null>;
};

/**
 * The summary as the confirmation screen (spec §7.3, MT-7): plays the story, holds the decision until Confirm,
 * saves with a loader shown at least one bounce, reads the Elo change from the rating projection (RT-3), then
 * offers the final actions. Reduced motion starts at the decision and shows every phase at its final frame.
 */
export function useSummaryFlow(
  input: SummaryInput,
  next: { onPlayAgain: () => void; onBackToLeague: () => void },
): SummaryFlow {
  const reduced = useReducedMotion();
  const facts = useMemo(() => summaryFacts(input), [input]);
  const [frame, setFrame] = useState(() => frameAt(facts, reduced ? 'decision' : 'story'));
  const shot = useRef<ShotHandle>(null);
  const running = useSummaryBeats({ frame, facts, reduced, setFrame, shot });
  const { confirm, saving } = useSummarySave(input, facts, setFrame);
  const { onPlayAgain, onBackToLeague } = next;
  const on = useMemo<SummaryHandlers>(
    () => ({
      onConfirm: () => void confirm(),
      onBack: () => {
        if (!saving.current) input.back();
      },
      onPlayAgain,
      onBackToLeague,
      onSkip: () => running.current?.skip(),
    }),
    [confirm, saving, input, onPlayAgain, onBackToLeague, running],
  );
  return { facts, frame, on, shot };
}
