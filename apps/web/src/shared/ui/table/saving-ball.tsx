import { useEffect, useLayoutEffect, useRef } from 'react';
import { MOTION } from '../motion';
import { EASE_IN_OUT, usePlay } from './use-play';

export type SavingBallProps = {
  label: string;
  /** The save is done: the bounce stops and the ball pops away (`quick`); reduced motion: it simply rests. */
  done?: boolean;
};

const BOUNCE_S = 0.52;

/**
 * A ball bouncing on a line while a save runs (a status, announced with its label). It loops until unmounted or
 * `done`; the parent decides how long it stays (the summary keeps it for at least one bounce). Reduced motion: the
 * ball rests.
 */
export function SavingBall({ label, done = false }: SavingBallProps) {
  const ball = useRef<HTMLSpanElement>(null);
  const shade = useRef<HTMLSpanElement>(null);
  const play = usePlay();
  useEffect(() => {
    if (done) return;
    const loop = { duration: BOUNCE_S, repeat: Infinity, ease: EASE_IN_OUT };
    const a = play(ball.current, { y: [0, -30, 0] }, loop);
    const b = play(shade.current, { scaleX: [1, 0.5, 1], opacity: [0.9, 0.35, 0.9] }, loop);
    return () => {
      a?.stop();
      b?.stop();
    };
  }, [play, done]);
  useLayoutEffect(() => {
    if (!done) return;
    const pop = play(
      ball.current,
      { scale: [1, 1.5, 0], opacity: [1, 1, 0] },
      { duration: MOTION.quick / 1000 },
    );
    return () => pop?.stop();
  }, [play, done]);
  return (
    <div role="status" className="font-text text-body text-line flex flex-col items-center gap-2">
      <div className="relative h-[46px] w-[90px]" aria-hidden="true">
        <span className="bg-line/60 absolute inset-x-0 bottom-0 h-0.5 rounded-full" />
        <span
          ref={shade}
          className="bg-ink/50 absolute bottom-[-1px] left-1/2 h-1 w-3 -translate-x-1/2 rounded-full"
        />
        <span
          ref={ball}
          data-testid="saving-ball"
          className="bg-ball absolute bottom-0.5 left-1/2 size-3 -translate-x-1/2 rounded-full"
        />
      </div>
      <span>{label}</span>
    </div>
  );
}
