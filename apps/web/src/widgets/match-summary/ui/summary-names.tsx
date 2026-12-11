import { useLayoutEffect, useRef, type RefObject } from 'react';
import { cn } from '../../../shared/lib/utils';
import { MOTION } from '../../../shared/ui/motion';
import { usePlay } from '../../../shared/ui/table/use-play';
import type { Position, SummaryFacts } from '../model/summary-facts';
import { UNDERLINE_MS } from '../model/summary-sequence';

export type SummaryNamesProps = {
  facts: SummaryFacts;
  marked: boolean;
  underlined: boolean;
  /** Filled with the name elements (the winner shot aims from one to the other). */
  refs: Readonly<Record<Position, RefObject<HTMLSpanElement | null>>>;
};

const POSITIONS = ['left', 'right'] as const;
const EASE_OUT: [number, number, number, number] = [...MOTION.easeOut];

/**
 * The players' names in table order. The winner's grows when marked; the underline is drawn from the screen edge
 * toward the net (mirrored on the right) and the loser dims. Long names end in an ellipsis, the full name in `title`.
 */
export function SummaryNames({ facts, marked, underlined, refs }: SummaryNamesProps) {
  return (
    <div className="grid w-full grid-cols-2 items-end gap-4">
      {POSITIONS.map((position) => (
        <PlayerName
          key={position}
          name={facts.names[position]}
          position={position}
          standing={
            facts.winner === null ? 'player' : facts.winner === position ? 'winner' : 'loser'
          }
          marked={marked}
          underlined={underlined}
          nameRef={refs[position]}
        />
      ))}
    </div>
  );
}

type PlayerNameProps = {
  name: string;
  position: Position;
  standing: 'winner' | 'loser' | 'player';
  marked: boolean;
  underlined: boolean;
  nameRef: RefObject<HTMLSpanElement | null>;
};

function PlayerName({ name, position, standing, marked, underlined, nameRef }: PlayerNameProps) {
  const line = useRef<HTMLSpanElement>(null);
  const was = useRef({ marked, underlined });
  const play = usePlay();
  const grown = standing === 'winner' && marked;
  const drawn = standing === 'winner' && underlined;
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { marked, underlined };
    if (grown && !before.marked) {
      play(nameRef.current, { scale: [0.8, 1] }, { duration: MOTION.move / 1000, ease: EASE_OUT });
    }
    if (drawn && !before.underlined) {
      play(line.current, { scaleX: [0, 1] }, { duration: UNDERLINE_MS / 1000, ease: EASE_OUT });
    }
  }, [grown, drawn, marked, underlined, play, nameRef]);

  return (
    <div className={cn('flex min-w-0', position === 'left' ? 'justify-start' : 'justify-end')}>
      <span
        ref={nameRef}
        data-testid={`${standing}-name`}
        title={name}
        className={cn(
          'relative inline-block max-w-full font-semibold',
          position === 'left' ? 'origin-bottom-left' : 'origin-bottom-right',
          grown ? 'text-title font-bold' : 'text-lead',
          standing === 'loser' && underlined && 'opacity-70',
        )}
      >
        <span className="block truncate">{name}</span>
        {standing === 'winner' ? (
          <span
            ref={line}
            data-testid="winner-underline"
            aria-hidden="true"
            className={cn(
              'bg-ball absolute inset-x-0 -bottom-1.5 h-1 rounded-full',
              // drawn from the screen edge toward the net
              position === 'left' ? 'origin-left' : 'origin-right',
              drawn ? 'scale-x-100' : 'scale-x-0',
            )}
          />
        ) : null}
      </span>
    </div>
  );
}
