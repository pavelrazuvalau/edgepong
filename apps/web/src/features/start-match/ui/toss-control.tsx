import type { Side } from '@edgepong/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import type { RandomSource } from '../../../shared/lib/random';
import { Button } from '../../../shared/ui';
import { useToss } from '../model/use-toss';
import { TossCourt } from './toss-court';

export type TossControlProps = {
  names: { A: string; B: string };
  /** The toss's only source of randomness: crypto-backed in the app, seeded in tests and the catalog. */
  random: RandomSource;
  onStart: (input: { firstServer: Side; leftSide: Side }) => void;
};

/**
 * Sides and serve before a live match (spec §7.4 step 3, mock-up 10): tap a half to give that player the serve,
 * "Swap sides", or "Random toss" — a fair `drawToss` whose ball bounces over the net exactly the drawn number of
 * times (reduced motion: the result at once; a tap on the table skips to it). "Start match" sends the server and
 * the player at the left end (`match.started`). Layout (§4.5): one column; phone landscape two columns, the table
 * left and the actions right; tablet and up a centred column.
 */
export function TossControl({ names, random, onStart }: TossControlProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const toss = useToss(random);
  const { leftSide, server, phase, swaps } = toss.state;
  const tossing = phase === 'tossing';

  return (
    <section
      aria-labelledby={titleId}
      data-testid="toss"
      data-toss={phase}
      className="font-text text-line min-w-0 short:grid short:max-w-none short:grid-cols-2 short:items-stretch short:gap-8 short:py-4 mx-auto flex min-h-full w-full max-w-[480px] flex-col gap-4 px-4 py-6"
    >
      <h2 id={titleId} className="sr-only">
        {t('newMatch.toss.title')}
      </h2>
      <TossCourt
        names={names}
        leftSide={leftSide}
        server={server}
        tossing={tossing}
        bounces={toss.state.toss?.bounces ?? null}
        ball={toss.ball}
        swaps={swaps}
        onHalf={toss.give}
      />
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex gap-2">
          <Button
            variant="secondary"
            surface="table"
            className="flex-1"
            disabled={tossing}
            onClick={toss.swap}
          >
            {t('newMatch.toss.swap')}
          </Button>
          <Button variant="secondary" surface="table" className="flex-1" onClick={toss.toss}>
            {t('newMatch.toss.random')}
          </Button>
        </div>
        <p className="text-body">{t('newMatch.toss.hint')}</p>
        <Button
          variant="primary"
          surface="table"
          className="mt-auto"
          disabled={server === null || tossing}
          onClick={() => {
            if (server !== null) onStart({ firstServer: server, leftSide });
          }}
        >
          {t('newMatch.toss.start')}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {server !== null && !tossing ? t('newMatch.toss.result', { name: names[server] }) : ''}
      </p>
    </section>
  );
}
