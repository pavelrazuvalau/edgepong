import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button } from '../../../shared/ui';

export type ScorerControlsProps = {
  onUndo: () => void;
  /** Absent in the remote layout, where the referee column is always shown. */
  onReferee?: (() => void) | undefined;
  onEdit: () => void;
};

/**
 * Undo (largest, under the thumb), Referee, Edit (spec §7.1). A row under the table on a phone; a column in the
 * side strip of a phone in landscape (`short`).
 */
export function ScorerControls({ onUndo, onReferee, onEdit }: ScorerControlsProps) {
  const { t } = useTranslation();
  return (
    <div className="flex gap-2 short:flex-col">
      <Button
        variant="secondary"
        surface="table"
        onClick={onUndo}
        className="text-title min-h-16 flex-[2] short:flex-none"
      >
        <span aria-hidden="true">↶</span>
        {t('scorer.undo')}
      </Button>
      {onReferee ? (
        <Button
          variant="secondary"
          surface="table"
          onClick={onReferee}
          className="min-h-16 flex-1 short:flex-none"
        >
          {t('scorer.referee')}
        </Button>
      ) : null}
      <Button
        variant="secondary"
        surface="table"
        onClick={onEdit}
        className="min-h-16 flex-1 short:flex-none"
      >
        {t('scorer.editButton')}
      </Button>
    </div>
  );
}
