import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { beforeFirstRally, tableOrder } from '../model/referee-rules';
import { AbandonDialog } from './abandon-dialog';
import { ExpediteDialog } from './expedite-dialog';
import { ServerDialog } from './server-dialog';

export type RefereeDialog = 'server' | 'expedite' | 'abandon';

export type RefereeDialogsProps = {
  /** The dialog shown, if any. */
  open: RefereeDialog | null;
  onClose: () => void;
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  /** The events of a dialog's action, in order. */
  onFinish: (...events: ScoreEvent[]) => void;
};

/** The common row's dialogs: Server is…, Start expedite, End the match — each turns its answer into events. */
export function RefereeDialogs({ open, onClose, state, names, onFinish }: RefereeDialogsProps) {
  const order = tableOrder(state);
  return (
    <>
      <ServerDialog
        open={open === 'server'}
        onClose={onClose}
        order={order}
        names={names}
        onServer={(server) => onFinish({ type: 'server.corrected', server })}
      />
      <ExpediteDialog
        open={open === 'expedite'}
        onClose={onClose}
        onStart={(ballInPlay) =>
          // An interrupted rally is replayed: the scorer logs its let too (05-live-scoring §1.1).
          onFinish(...(ballInPlay ? [{ type: 'let.called' } as const] : []), {
            type: 'expedite.started',
            ballInPlay,
          })
        }
      />
      <AbandonDialog
        open={open === 'abandon'}
        onClose={onClose}
        order={order}
        names={names}
        walkover={beforeFirstRally(state)}
        suspendedBy={state.suspendedBy}
        onAbandon={(event) => onFinish(event)}
      />
    </>
  );
}
