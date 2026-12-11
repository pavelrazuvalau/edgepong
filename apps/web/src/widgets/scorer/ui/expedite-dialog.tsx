import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, Dialog } from '../../../shared/ui';

export type ExpediteDialogProps = {
  open: boolean;
  onClose: () => void;
  /** `ballInPlay`: the ball was in play when the time limit was reached (Law 2.15.3). */
  onStart: (ballInPlay: boolean) => void;
};

/** Starts the expedite system; the next server depends on whether a rally was interrupted. */
export function ExpediteDialog({ open, onClose, onStart }: ExpediteDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('scorer.ref.expediteDialog.title')}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {t('scorer.ref.cancel')}
          </Button>
          <Button variant="secondary" onClick={() => onStart(false)}>
            {t('scorer.ref.expediteDialog.between')}
          </Button>
          <Button variant="primary" onClick={() => onStart(true)}>
            {t('scorer.ref.expediteDialog.inPlay')}
          </Button>
        </>
      }
    >
      <p>{t('scorer.ref.expediteDialog.hint')}</p>
    </Dialog>
  );
}
