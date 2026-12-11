import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, type Surface } from '../../../shared/ui';

/** The receiver's successful returns that win the point under the expedite system (Law 2.15.4). */
const RETURNS = 13;

export type ExpediteCounterProps = {
  receiverName: string;
  /** Changes when the rally ends (any score change): the count starts again from 0. */
  resetKey: string;
  /** The 13th return: award the point to the receiver (`point.won`, reason `expedite-13-returns`). */
  onThirteen: () => void;
  surface?: Surface;
};

/**
 * The expedite return counter (spec §7.2, 05-live-scoring §1.1): shown only while expedite is on; the only way the
 * scorer awards a point with a reason. Counts the receiver's returns in the current rally.
 */
export function ExpediteCounter({
  receiverName,
  resetKey,
  onThirteen,
  surface = 'table',
}: ExpediteCounterProps) {
  const { t } = useTranslation();
  const [counted, setCounted] = useState({ key: resetKey, n: 0 });
  const n = counted.key === resetKey ? counted.n : 0;
  const add = () => {
    if (n + 1 >= RETURNS) {
      setCounted({ key: resetKey, n: 0 });
      onThirteen();
      return;
    }
    setCounted({ key: resetKey, n: n + 1 });
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <p role="status" className="text-body flex min-w-0 flex-1 basis-40 gap-1">
        <span className="min-w-0 truncate">{t('scorer.expedite.by', { name: receiverName })}</span>
        <span className="font-display shrink-0 font-bold tabular-nums">
          {t('scorer.expedite.count', { count: n })}
        </span>
      </p>
      {/* secondary: the ball colour already marks the server on the court next to it (spec §4.1) */}
      <Button
        variant="secondary"
        surface={surface}
        aria-label={t('scorer.expedite.returnBy', { name: receiverName })}
        onClick={add}
      >
        {t('scorer.expedite.return')}
      </Button>
      <Button
        variant="quiet"
        surface={surface}
        aria-label={t('scorer.expedite.resetLabel')}
        onClick={() => setCounted({ key: resetKey, n: 0 })}
      >
        {t('scorer.expedite.reset')}
      </Button>
    </div>
  );
}
