import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { createSequence, type Beat, type BeatCtx } from '../../../shared/ui/motion';
import type { SummaryFacts } from './summary-facts';
import { frameAt, type SummaryFrame } from './summary-frame';
import { eloBeats, storyBeats } from './summary-sequence';

/** The winner shot, started by the story's `shot` beat (see WinnerShot). */
export type ShotHandle = { shoot: (ctx: BeatCtx) => Promise<void> };

type Args = {
  frame: SummaryFrame;
  facts: SummaryFacts;
  reduced: boolean;
  setFrame: Dispatch<SetStateAction<SummaryFrame>>;
  shot: RefObject<ShotHandle | null>;
};

/**
 * Plays the phase's beats: the story, then the decision; the Elo beat, then the final actions. Returns the
 * running sequence (null between them), whose `skip()` a tap calls. A cleanup (unmount, StrictMode) skips the
 * sequence and silences its acts, so a stale run never writes over the frame.
 */
export function useSummaryBeats({ frame, facts, reduced, setFrame, shot }: Args) {
  const running = useRef<{ skip: () => void } | null>(null);
  const { phase } = frame;
  useEffect(() => {
    if (phase !== 'story' && phase !== 'elo') return;
    let live = true;
    const patch = (p: Partial<SummaryFrame>) => {
      if (live) setFrame((f) => ({ ...f, ...p }));
    };
    const beats: Beat[] =
      phase === 'story'
        ? storyBeats(
            { games: facts.games.length, winner: facts.winner !== null },
            {
              reveal: (revealed) => patch({ revealed }),
              mark: () => patch({ marked: true }),
              shoot: (c) => (live && shot.current ? shot.current.shoot(c) : Promise.resolve()),
              underline: () => patch({ underlined: true }),
            },
          )
        : eloBeats({
            show: () => patch({ eloShown: true }),
            count: (eloStep) => patch({ eloStep }),
            settle: () => patch({ eloSettled: true }),
          });
    const after = phase === 'story' ? 'decision' : 'final';
    const sequence = createSequence(beats, { instant: reduced });
    running.current = sequence;
    sequence.run().then(
      (end) =>
        patch({ phase: after, ...(phase === 'story' ? { storyEnd: end } : { eloEnd: end }) }),
      (error: unknown) => {
        // Motion is decoration: a failed animation must not strand the result; go to the phase's last frame.
        reportError(error);
        if (live) {
          setFrame((f) => ({
            ...frameAt(facts, after, f.elo),
            error: f.error,
            eloFailed: f.eloFailed,
          }));
        }
      },
    );
    return () => {
      live = false;
      sequence.skip();
      running.current = null;
    };
  }, [phase, facts, reduced, setFrame, shot]);
  return running;
}
