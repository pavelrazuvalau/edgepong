import type { ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, Dialog, SegmentedControl } from '../../../shared/ui';
import { other } from '../model/referee-rules';

type Reason = Extract<ScoreEvent, { type: 'match.abandoned' }>['reason'];
const REASONS: readonly Reason[] = ['retired', 'walkover', 'disqualified', 'other'];

export type AbandonDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The players in table order; without a suspension each opening starts with Retired and the left player winning. */
  order: readonly [Side, Side];
  names: Readonly<Record<Side, string>>;
  /** Walkover is offered only while the match is unplayed (Reg 3.7.5.1). */
  walkover: boolean;
  /**
   * The player whose red card suspends play: each opening then starts with Disqualified and the opponent as winner
   * (Reg 3.5.2.8), still editable.
   */
  suspendedBy: Side | null;
  onAbandon: (event: Extract<ScoreEvent, { type: 'match.abandoned' }>) => void;
};

/**
 * The reason and the winner, afresh on each opening: Retired and the left player, or after a red card Disqualified
 * and the carded player's opponent (Reg 3.5.2.8).
 */
function useChoice(open: boolean, order: readonly [Side, Side], suspendedBy: Side | null) {
  const initialReason: Reason = suspendedBy === null ? 'retired' : 'disqualified';
  const initialWinner: Side = suspendedBy === null ? order[0] : other(suspendedBy);
  const [reason, setReason] = useState<Reason>(initialReason);
  const [winner, setWinner] = useState<Side>(initialWinner);
  // React's "adjust state when a prop changes": reset during render.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason(initialReason);
      setWinner(initialWinner);
    }
  }
  return { reason, setReason, winner, setWinner };
}

/**
 * "Retired / walkover…": ends the match by `match.abandoned` with a reason and a winner (none for "Other"). It
 * is a decisive event, so the scorer holds it for the summary to confirm; nothing ends here.
 */
export function AbandonDialog({
  open,
  onClose,
  order,
  names,
  walkover,
  suspendedBy,
  onAbandon,
}: AbandonDialogProps) {
  const { t } = useTranslation();
  const { reason, setReason, winner, setWinner } = useChoice(open, order, suspendedBy);
  const reasons = walkover ? REASONS : REASONS.filter((r) => r !== 'walkover');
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
          options={reasons.map((value) => ({ value, label: t(`scorer.ref.end.${value}`) }))}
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
