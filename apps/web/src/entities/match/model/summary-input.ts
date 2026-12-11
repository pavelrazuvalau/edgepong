import type { AppCoreError } from '@edgepong/app-core';
import type { Result, Side } from '@edgepong/domain';
import type { OverState } from '@edgepong/domain/scoring';

/**
 * What the match summary (the confirmation screen, spec §7.3, MT-7) gets, from the scorer or from an entered result.
 * Nothing is stored yet. From the scorer (the session holds the event that would end the match): `confirm` sends
 * the held event, `back` drops it and returns to the same scoring session (the scorer stays mounted meanwhile).
 * From an entered result (`useRecordResult` in features/record-result): `confirm` records the result, `back`
 * returns to the form.
 */
export interface SummaryInput {
  readonly names: { readonly A: string; readonly B: string };
  /** The side at the left end when the match ended (the court as it was last shown). */
  readonly leftSide: Side;
  /** The state the match ends in with the held event: finished, or abandoned. */
  readonly final: OverState;
  readonly rated: boolean;
  readonly leagueId: string;
  /** Player ids by side. */
  readonly players: { readonly A: string; readonly B: string };
  readonly confirm: () => Promise<Result<{ matchId: string }, AppCoreError>>;
  readonly back: () => void;
}
