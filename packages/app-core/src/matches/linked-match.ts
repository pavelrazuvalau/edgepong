import type { MatchOutcome, MatchRules } from '@edgepong/contracts';
import { ok, type PlayerId, type Result } from '@edgepong/domain';
import type { FixtureId } from '@edgepong/domain/tournament';
import type { AppCoreError } from '../shared/app-core-error.js';
import type { ChangeSet, RecordDraft } from '../shared/change-set.js';
import type { CoreDeps } from '../shared/deps.js';
import type { LeagueId, TournamentId } from '../shared/ids.js';
import type { ReadTx } from '../shared/store.js';
import type { Confirmation } from './confirmation.js';
import { applyCorrection, checkCorrectable } from './correction.js';
import { bumpMatchHistories } from './history.js';
import type { MatchRecord } from './match.record.js';
import { newMatchId } from './new-ids.js';

/** The fixture a tournament match plays (spec 4b §4.1). */
export interface MatchLink {
  readonly tournamentId: TournamentId;
  readonly fixtureId: FixtureId;
}

interface LinkedMatchCommon {
  readonly leagueId: LeagueId;
  readonly a: PlayerId;
  readonly b: PlayerId;
  readonly rules: MatchRules;
  readonly rated: boolean;
  readonly link: MatchLink;
  readonly playedAt: number;
  /** The time of the command: `createdAt` and `updatedAt`. */
  readonly now: number;
}

/** A live linked match starts without a result; one entered after the fact is finished with its outcome. */
export type LinkedMatchArgs = LinkedMatchCommon &
  (
    | { readonly mode: 'live'; readonly outcome: null; readonly confirmation: null }
    | {
        readonly mode: 'after-the-fact';
        readonly outcome: MatchOutcome;
        readonly confirmation: Confirmation | null;
      }
  );

/**
 * The record of a new tournament match (spec 4b §5.2), linked to its fixture. No membership check: the field of a
 * tournament froze at its draw, so a player who left the league since still plays. The caller has judged the
 * rules, the outcome and the confirmation; a live match also needs its `startedEvent`. Building the draft writes
 * nothing: the caller puts it and bumps the tournament watermark (`bumpMatchHistories` with `before: null`, which
 * also bumps the league's when the match counts for the rating) in the same change set.
 */
export function linkedMatchDraft(
  deps: Pick<CoreDeps, 'ids'>,
  args: LinkedMatchArgs,
): RecordDraft<'match'> {
  const { leagueId, a, b, rules, rated, link, playedAt, now, mode, outcome, confirmation } = args;
  return {
    id: newMatchId(deps),
    leagueId,
    a,
    b,
    players: [a, b],
    rules,
    rated,
    mode,
    status: mode === 'live' ? 'live' : 'finished',
    outcome,
    playedAt,
    // After the fact the time of play is the only known end; a live match has none yet.
    endedAt: outcome === null ? null : playedAt,
    confirmation,
    deletedAt: null,
    tournament: link,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Adds the voiding of a linked match to `changes` (spec 4b §4.1, TR-11): `status: 'voided'`, its events and
 * outcome kept as they were. It leaves the tournament's results and the rating like a deleted match: the
 * tournament watermark is bumped, the league's too when the match counted for the rating. Which matches may be
 * voided is the tournament's decision. The caller passes the match as read, neither voided nor deleted (a match
 * without a link is a programming error and throws). Several voids (and corrections) may share one change set:
 * the watermarks are bumped once per set.
 */
export async function voidMatch(
  tx: ReadTx,
  changes: ChangeSet,
  match: MatchRecord,
  now: number,
): Promise<ChangeSet> {
  if (match.tournament === null) {
    throw new TypeError(`voidMatch: match ${match.id} is not linked to a tournament`);
  }
  const { version, ...fields } = match;
  const voided: RecordDraft<'match'> = { ...fields, status: 'voided', updatedAt: now };
  const put = changes.put('match', voided, version);
  return bumpMatchHistories(tx, put, { before: match, after: voided, now });
}

/** A tournament correction of one linked match: the outcome and confirmation are judged by the caller. */
export interface LinkedCorrection {
  readonly match: MatchRecord;
  readonly outcome: MatchOutcome;
  /** Required for a live-mode match (kept in `result.corrected`), ignored for one entered after the fact. */
  readonly reason: string | null;
  readonly confirmation: Confirmation | null;
  readonly now: number;
}

/**
 * Adds the correction of a linked match to `changes` (spec 4b §5.3 step 3): exactly what `matches.correctResult`
 * does (`applyCorrection`) without its managed-match guard — after the fact the outcome is replaced, a live-mode
 * match appends `result.corrected` — bumping the league and tournament watermarks. A live or voided match is
 * `MATCH_NOT_FINISHED`; a live-mode match without a reason `VALIDATION_FAILED` on `reason`.
 */
export async function correctLinkedMatch(
  tx: ReadTx,
  deps: Pick<CoreDeps, 'ids'>,
  changes: ChangeSet,
  correction: LinkedCorrection,
): Promise<Result<{ changes: ChangeSet; match: RecordDraft<'match'> }, AppCoreError>> {
  const logReason = checkCorrectable(correction.match, correction.reason);
  if (!logReason.ok) return logReason;
  return ok(
    await applyCorrection(tx, deps, changes, { ...correction, logReason: logReason.value }),
  );
}
