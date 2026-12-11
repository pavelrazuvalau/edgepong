import type { AnimationPlaybackControls } from 'motion/react';
import { useImperativeHandle, useRef, type Ref, type RefObject } from 'react';
import { MOTION, pause, type BeatCtx } from '../../../shared/ui/motion';
import { usePlay } from '../../../shared/ui/table/use-play';
import { shotPath, type ShotPath } from '../model/shot-path';
import type { Position } from '../model/summary-facts';
import { SHOT_ARC_MS, SHOT_FLY_MS } from '../model/summary-sequence';
import type { ShotHandle } from '../model/use-summary-beats';

export type WinnerShotProps = {
  /** The positioned box the shot is drawn over (its fx layer fills it and clips the ball at its edges). */
  stage: RefObject<HTMLElement | null>;
  winner: RefObject<HTMLElement | null>;
  loser: RefObject<HTMLElement | null>;
  /** Where the winner stands: the shot goes left → right from the left, mirrored from the right. */
  side: Position;
  handle: Ref<ShotHandle>;
};

/** Mock-up 08 timings: the arc over the net, then the touch, the ring and the ball flying off the edge. */
const ARC_MS = SHOT_ARC_MS;
const FLY_MS = SHOT_FLY_MS;
const NET_MS = 900;
const FLINCH_MS = 220;
const sec = (ms: number) => ms / 1000;
const EASE_OUT: [number, number, number, number] = [...MOTION.easeOut];

type Play = ReturnType<typeof usePlay>;
type Parts = { net: HTMLElement; ball: HTMLElement; ring: HTMLElement; loser: HTMLElement };

/**
 * Variant B "over the net" (spec §7.3 step 2, mock-ups 07/08/15): a net appears between the names, the ball arcs
 * from the winner over it, touches the loser's side (a ring), flies off the edge, and the loser's name flinches
 * toward the shot. Mirrored for a winner on the right. Positions are written through the CSSOM and moves run on
 * Motion's `animate` (WAAPI), so the CSP holds; under reduced motion `usePlay` starts nothing and the story never
 * calls `shoot`. A skip completes every animation at its last frame.
 */
export function WinnerShot({ stage, winner, loser, side, handle }: WinnerShotProps) {
  const net = useRef<HTMLSpanElement>(null);
  const ball = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const play = usePlay();

  useImperativeHandle(
    handle,
    () => ({
      shoot: async (ctx: BeatCtx) => {
        const els = [
          stage.current,
          winner.current,
          loser.current,
          net.current,
          ball.current,
          ring.current,
        ];
        const [box, from, to, n, b, r] = els;
        if (ctx.instant || ctx.signal.aborted || !box || !from || !to || !n || !b || !r) return;
        const path = shotPath(
          box.getBoundingClientRect(),
          from.getBoundingClientRect(),
          to.getBoundingClientRect(),
          side,
        );
        await runShot({ net: n, ball: b, ring: r, loser: to }, path, play, ctx);
      },
    }),
    [stage, winner, loser, side, play],
  );

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <span
        ref={net}
        data-testid="shot-net"
        className="bg-line/55 absolute left-1/2 h-11 w-0.5 -translate-x-1/2 opacity-0"
      />
      <span
        ref={ring}
        className="border-ball absolute -mt-[7px] -ml-[7px] size-3.5 rounded-full border-2 opacity-0"
      />
      <span
        ref={ball}
        data-testid="shot-ball"
        className="bg-ball absolute top-0 left-0 -mt-1.5 -ml-1.5 size-3 rounded-full opacity-0"
      />
    </div>
  );
}

/** Plays the shot along `path`; resolves when the ball is off the edge, or at once on a skip (last frame). */
async function runShot(parts: Parts, path: ShotPath, play: Play, ctx: BeatCtx): Promise<void> {
  const { start, apex, touch, exit, dir } = path;
  parts.net.style.setProperty('top', `${start.y - 22}px`);
  parts.ring.style.setProperty('left', `${touch.x}px`);
  parts.ring.style.setProperty('top', `${touch.y}px`);
  const moves: AnimationPlaybackControls[] = [];
  const go = (...args: Parameters<Play>) => {
    const controls = play(...args);
    if (controls) moves.push(controls);
    return controls;
  };
  const netFade = go(
    parts.net,
    { opacity: [0, 1, 1, 0] },
    { duration: sec(NET_MS), times: [0, 0.2, 0.8, 1] },
  );
  try {
    go(
      parts.ball,
      { x: [start.x, apex.x, touch.x], y: [start.y, apex.y, touch.y], opacity: [1, 1, 1] },
      { duration: sec(ARC_MS), times: [0, 0.45, 1], ease: ['easeIn', 'easeOut'] },
    );
    await pause(ARC_MS, ctx);
    if (ctx.signal.aborted) return;
    go(
      parts.ring,
      { opacity: [1, 0], scale: [0.4, 2.4] },
      { duration: sec(ARC_MS), ease: EASE_OUT },
    );
    go(parts.loser, { x: [0, -3 * dir, 2 * dir, 0] }, { duration: sec(FLINCH_MS) });
    go(
      parts.ball,
      { x: [touch.x, exit.x], y: [touch.y, exit.y] },
      { duration: sec(FLY_MS), ease: [0.3, 0.6, 0.6, 1] },
    );
    await pause(FLY_MS, ctx);
  } finally {
    // Settle on the last frame: the ball off the edge, the ring faded, the loser back in place. The net fades out
    // on its own unless the story was skipped.
    for (const m of moves) if (m !== netFade || ctx.signal.aborted) m.complete();
  }
}
