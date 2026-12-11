import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import type { useToss } from '../model/use-toss';
import { LotChoice } from './lot-choice';

export type TossActionsProps = {
  toss: ReturnType<typeof useToss>;
  names: { A: string; B: string };
  onStart: (input: { firstServer: Side; leftSide: Side }) => void;
};

/**
 * The actions beside the toss table: "Swap sides" and "Random toss"; the hint, or after a lot the choices of its
 * winner and the opponent; "Start match" once someone serves.
 */
export function TossActions({ toss, names, onStart }: TossActionsProps) {
  const { t } = useTranslation();
  const { leftSide, server, phase, lot } = toss.state;
  const tossing = phase === 'tossing';
  return (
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
      {lot !== null && !tossing ? (
        <LotChoice lot={lot} names={names} onChoose={toss.choose} onAnswer={toss.answer} />
      ) : (
        <p className="text-body">{t('newMatch.toss.hint')}</p>
      )}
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
  );
}
