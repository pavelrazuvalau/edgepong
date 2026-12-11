import type { ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, Dialog, SegmentedControl } from '../../../shared/ui';

type Reason = Extract<ScoreEvent, { type: 'match.abandoned' }>['reason'];
const REASONS: readonly Reason[] = ['retired', 'walkover', 'disqualified', 'other'];

export type AbandonDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The players in table order; each opening starts with reason Retired and the first (left) player as winner. */
  order: readonly [Side, Side];
  names: Readonly<Record<Side, string>>;
  onAbandon: (event: Extract<ScoreEvent, { type: 'match.abandoned' }>) => void;
};

/**
 * "Retired / walkover…": ends the match by `match.abandoned` with a reason and a winner (none for "Other"). It
 * is a decisive event, so the scorer holds it for the summary to confirm; nothing ends here.
 */
export function AbandonDialog({ open, onClose, order, names, onAbandon }: AbandonDialogProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<Reason>('retired');
  const [winner, setWinner] = useState<Side>(order[0]);
  // Each opening starts afresh (React's "adjust state when a prop changes": reset during render).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason('retired');
      setWinner(order[0]);
    }
  }
  const end = () =>
    onAbandon(
      reason === 'other'
        ? { type: 'match.abandoned', reason }
        : { type: 'match.abandoned', reason, winner },
    );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('scorer.ref.end.title')}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {t('scorer.ref.cancel')}
          </Button>
          <Button variant="primary" onClick={end}>
            {t('scorer.ref.end.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="font-semibold">{t('scorer.ref.end.reason')}</p>
        <SegmentedControl
          label={t('scorer.ref.end.reason')}
          options={REASONS.map((value) => ({ value, label: t(`scorer.ref.end.${value}`) }))}
          value={reason}
          onChange={setReason}
        />
        {reason === 'other' ? (
          <p>{t('scorer.ref.end.otherHint')}</p>
        ) : (
          <>
            <p className="font-semibold">{t('scorer.ref.end.winner')}</p>
            <SegmentedControl
              label={t('scorer.ref.end.winner')}
              options={order.map((value) => ({ value, label: names[value] }))}
              value={winner}
              onChange={setWinner}
            />
          </>
        )}
      </div>
    </Dialog>
  );
}
