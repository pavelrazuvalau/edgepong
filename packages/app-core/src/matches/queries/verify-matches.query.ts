import { VerifyInput, type VerifyMismatch, type VerifyView } from '@edgepong/contracts';
import { err, ok } from '@edgepong/domain';
import { foldMatch } from '@edgepong/domain/scoring';
import { leagueReader } from '../../leagues/index.js';
import { appError } from '../../shared/app-core-error.js';
import { canonicalJson } from '../../shared/canonical-json.js';
import { StorageError } from '../../shared/storage-error.js';
import type { ReadTx } from '../../shared/store.js';
import { defineQuery } from '../../shared/use-case.js';
import type { MatchRecord } from '../match.record.js';
import { matchReader } from '../match-reader.js';

/**
 * `matches.verify` (spec 4a §5.4): re-folds the event log of every live-mode match of a league that is not
 * deleted and compares the result with the stored status and outcome (level 1); each difference is a
 * mismatch of kind `match`. After-the-fact outcomes are level 0, nothing to compare. A voided match (spec 4b
 * §4.1) is compared by its outcome alone: `voided` is a decision (level 0), not a fold result, while the outcome
 * it kept is still the fold of its log (a voided match takes no events and no correction). A log that does not
 * fold is level 0 itself broken: `STORAGE_CORRUPTED`. A fold is written with its events, so the check is always
 * `fresh`. Never writes.
 */
export const verifyMatches = defineQuery<VerifyInput, VerifyView>(
  'matches.verify',
  VerifyInput,
  (deps, _ctx, input) =>
    deps.store.read(async (tx) => {
      const league = await leagueReader.get(tx, input.leagueId);
      if (league === undefined) {
        return err(appError('LEAGUE_NOT_FOUND', { leagueId: input.leagueId }));
      }
      const mismatches: VerifyMismatch[] = [];
      for (const m of await tx.byIndex('match', 'byLeague', league.id)) {
        if (m.mode === 'live' && m.deletedAt === null && !(await foldsToStored(tx, m))) {
          mismatches.push({ level: 1, kind: 'match', id: m.id });
        }
      }
      return ok({ leagueId: league.id, ok: mismatches.length === 0, fresh: true, mismatches });
    }),
);

/** Whether the fold of the stored log of `m` gives its stored status (unless voided) and outcome. */
async function foldsToStored(tx: ReadTx, m: MatchRecord): Promise<boolean> {
  const events = await matchReader.events(tx, m.id);
  const folded = foldMatch(
    m.rules,
    events.map((e) => e.event),
  );
  if (!folded.ok || folded.value.status === 'not-started') {
    const reason = folded.ok ? 'log-not-started' : folded.error.code;
    throw new StorageError('STORAGE_CORRUPTED', { kind: 'matchEvent', id: m.id, reason });
  }
  const state = folded.value;
  const status = state.status === 'in-progress' ? 'live' : state.status;
  const outcome = state.status === 'in-progress' ? null : state.outcome;
  const sameStatus = m.status === 'voided' || m.status === status;
  return sameStatus && canonicalJson(m.outcome) === canonicalJson(outcome);
}
