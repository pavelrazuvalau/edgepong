import { m } from 'motion/react';
import { useState } from 'react';
import { MOTION, useReducedMotion } from '../../../shared/ui/motion';

const TOKENS = [
  { name: 'dur-instant', ms: MOTION.instant, ease: MOTION.easeOut, easeName: 'ease-out' },
  { name: 'dur-quick', ms: MOTION.quick, ease: MOTION.easeOut, easeName: 'ease-out' },
  { name: 'dur-move', ms: MOTION.move, ease: MOTION.easeOut, easeName: 'ease-out' },
  { name: 'dur-move', ms: MOTION.move, ease: MOTION.easeInOut, easeName: 'ease-in-out' },
] as const;

/** A ball slides along its track; the button replays it. Reduced motion: an instant change to the final frame. */
function TokenRow({ token }: { token: (typeof TOKENS)[number] }) {
  const reduced = useReducedMotion();
  const [played, setPlayed] = useState(false);
  return (
    <li className="grid gap-2 border-b border-rule py-3">
      <button
        type="button"
        onClick={() => {
          setPlayed((p) => !p);
        }}
        className="min-h-touch rounded-control bg-table px-3 text-left text-body text-line"
      >
        Replay {token.name} · {token.ms} ms · {token.easeName}
      </button>
      <div className="h-6 rounded-control bg-table-deep">
        <m.div
          className="size-6 rounded-full bg-ball"
          initial={false}
          animate={{ x: played ? '1000%' : '0%' }}
          transition={{ duration: reduced ? 0 : token.ms / 1000, ease: token.ease }}
        />
      </div>
    </li>
  );
}

export function MotionTokens() {
  return (
    <div className="p-4">
      <h2 className="font-display text-title font-bold">Motion tokens</h2>
      <p className="text-label">
        Each button replays one token. With reduced motion the ball jumps to its final frame.
      </p>
      <ul>
        {TOKENS.map((token) => (
          <TokenRow key={`${token.name}-${token.easeName}`} token={token} />
        ))}
      </ul>
    </div>
  );
}
