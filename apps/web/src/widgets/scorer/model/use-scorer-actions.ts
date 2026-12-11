import type { ScoreEvent } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import { useState } from 'react';
import type { ScoreEditTarget } from '../../../entities/match';
import type { ScorerSession } from '../../../features/score-match';

/**
 * The scorer's actions over the session, with what the screen tracks about them: `quiet` (an edit's batch
 * acknowledges the games it adds without the game-end pause, until the next action) and `lets` (lets sent
 * from here: a replayed rally restarts the expedite return count).
 */
export function useScorerActions(session: ScorerSession) {
  const [quiet, setQuiet] = useState(false);
  const [lets, setLets] = useState(0);
  const act = (run: () => Promise<unknown>) => {
    setQuiet(false);
    void run();
  };
  return {
    quiet,
    lets,
    point: (side: Side) => act(() => session.point(side)),
    undo: () => act(() => session.undo()),
    event: (event: ScoreEvent) => {
      if (event.type === 'let.called') setLets((n) => n + 1);
      act(() => session.referee(event));
    },
    applyEdit: (target: ScoreEditTarget) => {
      setQuiet(true);
      return session.applyEdit(target);
    },
  };
}
