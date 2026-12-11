import type { LiveMatchState, MatchView } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useState } from 'react';
import type { SummaryInput } from '../../../entities/match';
import type { ScorerSession } from '../../../features/score-match';
import { cn } from '../../../shared/lib/utils';
import { useEnds } from '../model/use-ends';
import { useHandOver } from '../model/use-hand-over';
import { useScorerActions } from '../model/use-scorer-actions';
import { CourtArea } from './court-area';
import { ScorerControls } from './scorer-controls';
import { ScorerHeader } from './scorer-header';
import { ScorerPanels } from './scorer-panels';
import { ScorerStatus } from './scorer-status';

export type LiveScorerProps = {
  session: ScorerSession;
  /** The session's view; `state` is its live state. */
  view: MatchView;
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  remote: boolean;
  /** Called once per held decision, with the sides as the court shows them. */
  onFinished: (summary: SummaryInput) => void;
};

/**
 * The scorer over a live state (spec §7.1, §7.2). DOM order is the focus order: header, the halves, status,
 * Undo / Referee / Edit, then the remote layout's referee column. Phone: one column; `short` (phone landscape):
 * the controls become a side strip; remote: a grid with the referee column on the right.
 */
export function LiveScorer({ session, view, state, names, remote, onFinished }: LiveScorerProps) {
  const [panel, setPanel] = useState<'referee' | 'edit' | null>(null);
  const actions = useScorerActions(session);
  const ends = useEnds(state, actions.quiet);
  useHandOver(session, { view, names, leftSide: ends.left }, onFinished);
  // A held decision (a decisive point, a penalty point, an abandonment) hands over to the summary: no sheet may
  // stay open over it (adjusted during render), and the panels unmount meanwhile, so an animated sheet does not
  // keep its modal <dialog> (and the inert page) through its exit while the summary takes the focus.
  const held = session.pending !== null;
  if (held && panel !== null) setPanel(null);

  return (
    <div
      className={cn(
        'font-text text-line h-full min-h-0 w-full min-w-0 gap-3 p-3',
        remote
          ? 'grid grid-cols-[minmax(0,1fr)_22rem] grid-rows-[minmax(0,1fr)_auto]'
          : 'flex flex-col short:flex-row',
      )}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <ScorerHeader state={state} />
        <CourtArea
          state={state}
          names={names}
          ends={ends}
          remote={remote}
          onPoint={actions.point}
        />
      </div>
      <div
        className={cn(
          'flex min-w-0 flex-col gap-2',
          !remote && 'short:w-48 short:shrink-0 short:justify-end',
        )}
      >
        <ScorerStatus
          state={state}
          names={names}
          error={session.error}
          lets={actions.lets}
          onEvent={actions.event}
        />
        <ScorerControls
          onUndo={actions.undo}
          onReferee={remote ? undefined : () => setPanel('referee')}
          onEdit={() => setPanel('edit')}
        />
      </div>
      {held ? null : (
        <ScorerPanels
          remote={remote}
          open={panel}
          onClose={() => setPanel(null)}
          state={state}
          names={names}
          onEvent={actions.event}
          letCalled={session.letCalled}
          onApply={actions.applyEdit}
        />
      )}
    </div>
  );
}
