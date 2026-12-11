import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Sheet } from '../../../shared/ui';
import { RefereePanel } from './referee-panel';

export type RefereeSheetProps = {
  open: boolean;
  onClose: () => void;
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  onEvent: (event: ScoreEvent) => void;
  /** See `RefereePanelProps.letCalled`. */
  letCalled?: boolean;
};

/**
 * The referee controls on a phone: a bottom sheet over the dimmed table (spec §7.2). It stays open for timeouts,
 * cards and lets (the marks update in place) and closes after a dialog's action.
 */
export function RefereeSheet({
  open,
  onClose,
  state,
  names,
  onEvent,
  letCalled = false,
}: RefereeSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('scorer.referee')}>
      <RefereePanel
        state={state}
        names={names}
        onEvent={onEvent}
        onDone={onClose}
        letCalled={letCalled}
      />
    </Sheet>
  );
}
