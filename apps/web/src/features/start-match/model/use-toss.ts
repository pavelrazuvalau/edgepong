import type { Side } from '@edgepong/domain';
import { useEffect, useRef, useState } from 'react';
import { drawToss, type Toss } from '../../../entities/match';
import type { RandomSource } from '../../../shared/lib/random';
import { createSequence, pause, useReducedMotion, type Beat } from '../../../shared/ui/motion';
import { usePlay } from '../../../shared/ui/table/use-play';
import { answer as answerLot, choose, drawnLot, lotServer, type Lot, type LotChoice } from './lot';
import { tossFlights, type Flight } from './toss-flights';

/** `done` / `skipped`: how the last random toss ended (a marker for the browser test, like the summary's). */
export type TossPhase = 'idle' | 'tossing' | 'done' | 'skipped';

export type TossState = {
  /** The player at the left end. */
  leftSide: Side;
  /** Who serves first; null until a half is tapped or the choices after a lot are made. */
  server: Side | null;
  /** The last random toss's lot and the choices made after it; null on the manual path. */
  lot: Lot | null;
  phase: TossPhase;
  /** The toss in the air, or the last one. */
  toss: Toss | null;
  /** Counts changes of ends, so the halves can slide past each other. */
  swaps: number;
};

/** One flight over the net: the mock-up's 190 ms per bounce (6-11 bounces, 1.1-2.1 s), far under one beat. */
export const FLIGHT_MS = 190;
/** How much bigger the ball looks at the top of its hop (the court is seen from above). */
const HOP_SCALE = 1.8;

const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

type Play = ReturnType<typeof usePlay>;

/** The state with `lot`, serving whom the lot's choices give. */
const withLot = (s: TossState, lot: Lot | null): TossState =>
  lot === null ? s : { ...s, lot, server: lotServer(lot) };

/** One beat per flight: counts it on the ball (`data-flights`) and plays it unless the beat is instant. */
function flightBeat(ball: HTMLElement, flight: Flight, index: number, play: Play): Beat {
  return {
    name: `flight-${index + 1}`,
    run: async (ctx) => {
      ball.setAttribute('data-flights', String(index + 1));
      if (ctx.instant) return;
      // The ball rests at the centre of the left half; the right half's centre is half the court further.
      const half = (ball.parentElement?.clientWidth ?? 0) / 2;
      const x = (end: 'left' | 'right') => (end === 'left' ? 0 : half);
      const controls = play(
        ball,
        { x: [x(flight[0]), half / 2, x(flight[1])], scale: [1, HOP_SCALE, 1] },
        { duration: FLIGHT_MS / 1000, times: [0, 0.5, 1], ease: 'linear' },
      );
      await pause(FLIGHT_MS, ctx);
      controls?.complete();
    },
  };
}

/**
 * Flies the ball over the net `toss.bounces` times and calls `land` with how the flights ended; returns their skip.
 * Motion is decoration: the lot is already drawn, so a flight that throws is reported and lands as skipped.
 */
function flyToss(
  ball: HTMLElement,
  toss: Toss,
  motion: { reduced: boolean; play: Play },
  land: (ended: 'done' | 'skipped') => void,
): () => void {
  const beats = tossFlights(toss.bounces).map((f, i) => flightBeat(ball, f, i, motion.play));
  const sequence = createSequence(beats, { instant: motion.reduced });
  sequence.run().then(land, (error: unknown) => {
    reportError(error);
    land('skipped');
  });
  return () => sequence.skip();
}

/**
 * The sides-and-serve step (spec §7.4 step 3): a tap gives a player the serve, `swap` changes ends, `toss` draws a
 * fair lot with `drawToss(random)` and flies the ball over the net exactly `bounces` times; the player at the end
 * where it lands wins the lot (reduced motion: at once). Then the choices of Law 2.13.1–2.13.2: the winner
 * `choose`s serve, receive or the end, the opponent takes the other (the end through `swap`, serve or receive
 * through `answer`). A tap while the ball is in the air (`skip`) jumps to where it lands — it never picks a server
 * itself; a tap on a half afterwards overrides the lot by hand. The ball element is the one `ball` is attached to
 * while `phase` is `tossing`.
 */
export function useToss(random: RandomSource) {
  const [state, setState] = useState<TossState>({
    leftSide: 'A',
    server: null,
    lot: null,
    phase: 'idle',
    toss: null,
    swaps: 0,
  });
  const ball = useRef<HTMLSpanElement>(null);
  const skipRef = useRef<() => void>(() => undefined);
  const reduced = useReducedMotion();
  const play = usePlay();

  const { phase, toss, leftSide } = state;
  useEffect(() => {
    const element = ball.current;
    if (phase !== 'tossing' || toss === null || element === null) return;
    let live = true;
    const skip = flyToss(element, toss, { reduced, play }, (ended) => {
      if (live) setState((s) => ({ ...s, phase: ended, lot: drawnLot(toss.lotEnd, leftSide) }));
    });
    skipRef.current = skip;
    return () => {
      live = false;
      skipRef.current = () => undefined;
      skip();
    };
  }, [phase, toss, leftSide, reduced, play]);

  const tossing = phase === 'tossing';
  return {
    state,
    ball,
    /** A tap on a half: that player serves (by hand, the lot dropped); while the ball flies, a skip instead. */
    give: (side: Side) => {
      if (tossing) skipRef.current();
      else setState((s) => ({ ...s, server: side, lot: null }));
    },
    /** The lot winner's choice. */
    choose: (choice: LotChoice) => {
      setState((s) => withLot(s, s.lot && choose(s.lot, choice)));
    },
    /** The opponent's choice after the winner chose the end. */
    answer: (answer: 'serve' | 'receive') => {
      setState((s) => withLot(s, s.lot && answerLot(s.lot, answer)));
    },
    swap: () => {
      if (tossing) return;
      setState((s) => ({ ...s, leftSide: other(s.leftSide), swaps: s.swaps + 1 }));
    },
    /** Random toss; pressed again while the ball flies, a skip. */
    toss: () => {
      if (tossing) {
        skipRef.current();
        return;
      }
      const next = drawToss(random);
      setState((s) => ({ ...s, phase: 'tossing', toss: next, server: null, lot: null }));
    },
  };
}
