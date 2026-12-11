import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../button';
import { MOTION } from '../motion';
import { usePlay } from './use-play';

export type GameEndOverlayProps = {
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
};

/**
 * The game-end card over the court. Not a modal: it fills the nearest positioned ancestor (the court's frame), the
 * court stays in the page, and the action takes focus when it appears so one keypress continues. Fades in (`quick`).
 */
export function GameEndOverlay({ title, detail, actionLabel, onAction }: GameEndOverlayProps) {
  const titleId = useId();
  const detailId = useId();
  const root = useRef<HTMLDivElement>(null);
  const play = usePlay();
  useLayoutEffect(() => {
    play(root.current, { opacity: [0, 1] }, { duration: MOTION.quick / 1000 });
    root.current?.querySelector<HTMLElement>('button')?.focus();
  }, [play]);
  return (
    <div
      ref={root}
      role="group"
      aria-labelledby={titleId}
      aria-describedby={detailId}
      className="bg-table-deep/90 text-line absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center"
    >
      <h2 id={titleId} className="font-display text-heading max-w-full font-bold break-words">
        {title}
      </h2>
      <p id={detailId} className="font-text text-lead max-w-full tabular-nums">
        {detail}
      </p>
      <Button variant="primary" surface="table" onClick={onAction}>
        {actionLabel}
      </Button>
    </div>
  );
}
