import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, type Surface } from '../../../shared/ui';
import { canStartExpedite, tableOrder } from '../model/referee-rules';
import { AbandonDialog } from './abandon-dialog';
import { ExpediteDialog } from './expedite-dialog';
import { ServerDialog } from './server-dialog';

export type RefereeCommonProps = {
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  surface: Surface;
  onEvent: (event: ScoreEvent) => void;
  onDone?: (() => void) | undefined;
};

/** The common row: Let, Server is…, Expedite, Retired / walkover… with their dialogs. */
export function RefereeCommon({ state, names, surface, onEvent, onDone }: RefereeCommonProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const [open, setOpen] = useState<'server' | 'expedite' | 'abandon' | null>(null);
  const order = tableOrder(state);
  const suspended = state.suspendedBy !== null;
  const close = () => setOpen(null);
  const finish = (...events: ScoreEvent[]) => {
    setOpen(null);
    for (const event of events) onEvent(event);
    onDone?.();
  };
  const action = (label: string, onClick: () => void, disabled = suspended) => (
    <Button variant="secondary" surface={surface} disabled={disabled} onClick={onClick}>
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
        {action(
          state.expedite ? t('scorer.ref.expediteOn') : t('scorer.ref.expedite'),
          () => setOpen('expedite'),
          suspended || !canStartExpedite(state),
        )}
        {action(t('scorer.ref.abandon'), () => setOpen('abandon'), false)}
      </div>
      <ServerDialog
        open={open === 'server'}
        onClose={close}
        order={order}
        names={names}
        onServer={(server) => finish({ type: 'server.corrected', server })}
      />
      <ExpediteDialog
        open={open === 'expedite'}
        onClose={close}
        onStart={(ballInPlay) =>
          // An interrupted rally is replayed: the scorer logs its let too (05-live-scoring §1.1).
          finish(...(ballInPlay ? [{ type: 'let.called' } as const] : []), {
            type: 'expedite.started',
            ballInPlay,
          })
        }
      />
      <AbandonDialog
        open={open === 'abandon'}
        onClose={close}
        order={order}
        names={names}
        onAbandon={(event) => finish(event)}
      />
    </section>
  );
}
