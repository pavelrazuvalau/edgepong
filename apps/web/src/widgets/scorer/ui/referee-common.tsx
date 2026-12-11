import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, type Surface } from '../../../shared/ui';
import { canStartExpedite } from '../model/referee-rules';
import { RefereeDialogs, type RefereeDialog } from './referee-dialogs';

export type RefereeCommonProps = {
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  surface: Surface;
  onEvent: (event: ScoreEvent) => void;
  onDone?: (() => void) | undefined;
  /** See `RefereePanelProps.letCalled`. */
  letCalled: boolean;
};

/** The common row: Let, Server is…, Swap ends, Expedite, Retired / walkover… with their dialogs. */
export function RefereeCommon({
  state,
  names,
  surface,
  onEvent,
  onDone,
  letCalled,
}: RefereeCommonProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const [open, setOpen] = useState<RefereeDialog | null>(null);
  const suspended = state.suspendedBy !== null;
  const close = () => setOpen(null);
  const finish = (...events: ScoreEvent[]) => {
    setOpen(null);
    for (const event of events) onEvent(event);
    onDone?.();
  };
  const action = (label: string, onClick: () => void, disabled = suspended, className?: string) => (
    <Button
      variant="secondary"
      surface={surface}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {label}
    </Button>
  );
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-body font-semibold">
        {t('scorer.ref.common')}
      </h3>
      <div className="grid grid-cols-2 gap-2">
        {action(t('scorer.ref.let'), () => onEvent({ type: 'let.called' }))}
        {action(t('scorer.ref.serverIs'), () => setOpen('server'))}
        {/* Law 2.14.2: an ends error is corrected as soon as it is discovered; the domain toggles the ends. */}
        {action(t('scorer.ref.swapEnds'), () => finish({ type: 'sides.swapped' }))}
        {action(
          state.expedite ? t('scorer.ref.expediteOn') : t('scorer.ref.expedite'),
          () => setOpen('expedite'),
          suspended || !canStartExpedite(state),
        )}
        {action(t('scorer.ref.abandon'), () => setOpen('abandon'), false, 'col-span-2')}
      </div>
      <RefereeDialogs
        open={open}
        onClose={close}
        state={state}
        names={names}
        letCalled={letCalled}
        onFinish={finish}
      />
    </section>
  );
}
