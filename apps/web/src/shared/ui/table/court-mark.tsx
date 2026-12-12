import { useTranslation } from 'react-i18next';
import '../../i18n';
import type { BadgeKind } from '../badge';
import { cn } from '../../lib/utils';

/** The marks a court half can carry: cards and the time-out. */
export type CourtMarkKind = Extract<BadgeKind, 'yellow' | 'yellow-red' | 'red' | 'timeout'>;

const CARD = 'block h-[1em] w-[0.7em] rounded-[0.1em] shadow-[0_0_0_1.5px_rgb(0_0_0/0.25)]';

function Card({ colour, className }: { colour: 'yellow' | 'red'; className?: string }) {
  return (
    <span
      data-card={colour}
      className={cn(CARD, colour === 'yellow' ? 'bg-card-yellow' : 'bg-card-red', className)}
    />
  );
}

/**
 * A court mark as scoreboards draw it: a yellow or a red card shape, a yellow and a red card fanned (overlapped and
 * offset) for yellow-red, and "T" in an outlined box for a time-out. Sized by the surrounding font size (about 1em high).
 * An image named with the badge text, so assistive technology and the tooltip still say "Yellow card".
 */
export function CourtMark({ kind }: { kind: CourtMarkKind }) {
  const { t } = useTranslation();
  const name = t(`structure.badge.${kind}`);
  return (
    <span role="img" aria-label={name} title={name} className="inline-flex shrink-0 items-end">
      {kind === 'yellow' ? <Card colour="yellow" /> : null}
      {kind === 'red' ? <Card colour="red" /> : null}
      {kind === 'yellow-red' ? (
        // fanned by offset, not rotation, so the pair stays inside its one-line box
        <span className="relative block h-[1.15em] w-[1.05em]">
          <Card colour="yellow" className="absolute bottom-0 left-0" />
          <Card colour="red" className="absolute bottom-[0.15em] left-[0.35em]" />
        </span>
      ) : null}
      {kind === 'timeout' ? (
        <span className="border-line font-display grid h-[1em] w-[1em] place-items-center rounded-[0.15em] border-2 text-[0.7em] leading-none font-extrabold">
          T
        </span>
      ) : null}
    </span>
  );
}
