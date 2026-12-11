import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, Dialog } from '../../../shared/ui';

export type ServerDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The players in table order. */
  order: readonly [Side, Side];
  names: Readonly<Record<Side, string>>;
  onServer: (server: Side) => void;
};

/** "Server is…": fixes a wrong serving order from the next point (`server.corrected`); points played stand. */
export function ServerDialog({ open, onClose, order, names, onServer }: ServerDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('scorer.ref.server.title')}
      actions={
        <Button variant="quiet" onClick={onClose}>
          {t('scorer.ref.cancel')}
        </Button>
      }
    >
      <p>{t('scorer.ref.server.hint')}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {order.map((side) => (
          <Button
            key={side}
            variant="secondary"
            title={names[side]}
            className="min-w-0"
            onClick={() => onServer(side)}
          >
            <span className="min-w-0 truncate">{names[side]}</span>
          </Button>
        ))}
      </div>
    </Dialog>
  );
}
