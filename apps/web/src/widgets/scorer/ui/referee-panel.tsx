import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import '../../../shared/i18n';
import type { Surface } from '../../../shared/ui';
import { tableOrder } from '../model/referee-rules';
import { PlayerReferee } from './player-referee';
import { RefereeCommon } from './referee-common';

export type RefereePanelProps = {
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  onEvent: (event: ScoreEvent) => void;
  /** After an action that ends the referee's errand (server fixed, expedite started, match ended). */
  onDone?: () => void;
  /** `page` in the sheet, `table` in the remote layout's column. */
  surface?: Surface;
  /**
   * A let the session stored stands (`ScorerSession.letCalled`): a let is a rally (Law 2.5), so End match no longer
   * offers Walkover even at 0 : 0. Required: a host that forgot it would offer Walkover after a let.
   */
  letCalled: boolean;
};

/**
 * The referee's controls (spec §7.2, 05-live-scoring "Scorer UI"): a section per player in table order (timeout,
 * the next card by the rules, Red, received cards as marks) and a common row (Let, Server is…, Swap ends, Expedite,
 * Retired / walkover…). No point-reason buttons: the expedite return counter on the scorer is the only reason.
 * While a red card suspends play only ending the match is offered (undo resumes it).
 */
export function RefereePanel({
  state,
  names,
  onEvent,
  onDone,
  surface = 'page',
  letCalled,
}: RefereePanelProps) {
  return (
    // Two player sections side by side from 22rem of panel width; stacked below (a 320 px phone's sheet).
    <div className="font-text @container flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2 @min-[22rem]:grid-cols-2">
        {tableOrder(state).map((side) => (
          <PlayerReferee
            key={side}
            side={side}
            name={names[side]}
            state={state}
            surface={surface}
            onEvent={onEvent}
          />
        ))}
      </div>
      <RefereeCommon
        state={state}
        names={names}
        surface={surface}
        onEvent={onEvent}
        onDone={onDone}
        letCalled={letCalled}
      />
    </div>
  );
}
