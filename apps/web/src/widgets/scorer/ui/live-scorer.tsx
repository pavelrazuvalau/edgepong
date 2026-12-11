import type { LiveMatchState, ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useState } from 'react';
import type { ScorerSession } from '../../../features/score-match';
import { cn } from '../../../shared/lib/utils';
import { useEnds } from '../model/use-ends';
import { CourtArea } from './court-area';
import { ScorerControls } from './scorer-controls';
import { ScorerHeader } from './scorer-header';
import { ScorerPanels } from './scorer-panels';
import { ScorerStatus } from './scorer-status';

export type LiveScorerProps = {
  session: ScorerSession;
  state: LiveMatchState;
  names: Readonly<Record<Side, string>>;
  remote: boolean;
};

/**
 * The scorer over a live state (spec §7.1, §7.2). DOM order is the focus order: header, the halves, status,
 * Undo / Referee / Edit, then the remote layout's referee column. Phone: one column; `short` (phone landscape):
 * the controls become a side strip; remote: a grid with the referee column on the right.
 */
export function LiveScorer({ session, state, names, remote }: LiveScorerProps) {
  const [panel, setPanel] = useState<'referee' | 'edit' | null>(null);
  // An edit's batch acknowledges the games it adds without the game-end pause, until the next action.
  const [quiet, setQuiet] = useState(false);
  const ends = useEnds(state, quiet);
  const act = (run: () => Promise<unknown>) => {
    setQuiet(false);
    void run();
  };
  const onEvent = (event: ScoreEvent) => act(() => session.referee(event));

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
          onPoint={(side) => act(() => session.point(side))}
        />
      </div>
      <div
        className={cn(
          'flex min-w-0 flex-col gap-2',
          !remote && 'short:w-48 short:shrink-0 short:justify-end',
        )}
      >
        <ScorerStatus state={state} names={names} error={session.error} onEvent={onEvent} />
        <ScorerControls
          onUndo={() => act(() => session.undo())}
          onReferee={remote ? undefined : () => setPanel('referee')}
          onEdit={() => setPanel('edit')}
        />
      </div>
      <ScorerPanels
        remote={remote}
        open={panel}
        onClose={() => setPanel(null)}
        state={state}
        names={names}
        onEvent={onEvent}
        onApply={(target) => {
          setQuiet(true);
          return session.applyEdit(target);
        }}
      />
    </div>
  );
}
