import type { Side } from '@edgepong/domain';
import type { SummaryInput } from '../../../entities/match';
import { useScorerSession } from '../../../features/score-match';
import { ScorerView } from './scorer-view';

export type ScorerScreenProps = {
  matchId: string;
  names: Readonly<Record<Side, string>>;
  /** The session holds the event that would end the match: show the summary (spec §7.3). */
  onFinished: (summary: SummaryInput) => void;
};

/**
 * The live scoring screen (spec §7.1, §7.2; LV-1, LV-2, LV-9) over `useScorerSession(matchId)`: big "+1" halves,
 * Undo / Referee / Edit, the referee sheet (a permanent column in the remote layout) and the edit form. Layout by
 * the viewport: phone portrait (controls under the table), phone landscape (`short`: controls in a side strip),
 * remote (`REMOTE_QUERY`, wide and tall: digits sized for a distance and the referee column).
 *
 * Contract with the parent: when the session holds the decisive event, `onFinished(summary)` is called once and
 * nothing is stored as finished. The screen does not unmount itself and must not be remounted: the parent shows
 * the summary while this stays mounted (hide it with `hidden` / `inert`), because the session lives here and a
 * remount cannot resume a started match until a core query for a live match's events exists (see `openingLog`).
 * `summary.back()` drops the held event and scoring continues in the same session; `summary.confirm()` stores it.
 */
export function ScorerScreen({ matchId, names, onFinished }: ScorerScreenProps) {
  const session = useScorerSession(matchId);
  return <ScorerView session={session} names={names} onFinished={onFinished} />;
}
