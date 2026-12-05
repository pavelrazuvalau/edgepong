import type { ScoreEvent } from '@edgepong/contracts';
import { foldMatch } from '@edgepong/domain/scoring';
import { canonicalJson } from '../shared/canonical-json.js';
import type { StorageFailureReason } from '../shared/storage-error.js';
import type { MatchRecord } from './match.record.js';

/**
 * Whether a live-mode match's stored `status` and `outcome` (level 1) are the fold of its log: `same`, or the
 * reason the log itself does not fold (`log-not-started`, or the domain's code) — level 0 broken.
 */
export type StoredFold =
  | { readonly folds: true; readonly same: boolean }
  | { readonly folds: false; readonly reason: StorageFailureReason };

/**
 * Re-folds `events` (the match's log in `seq` order) with the match's rules and compares the result with the
 * stored status and outcome (spec 4a §5.4). A voided match (spec 4b §4.1) is compared by its outcome alone:
 * `voided` is a decision, not a fold result, while the outcome it kept is still the fold of its log.
 */
export function checkStoredFold(
  m: Pick<MatchRecord, 'rules' | 'status' | 'outcome'>,
  events: readonly ScoreEvent[],
): StoredFold {
  const folded = foldMatch(m.rules, events);
  if (!folded.ok) return { folds: false, reason: folded.error.code };
  const state = folded.value;
  if (state.status === 'not-started') return { folds: false, reason: 'log-not-started' };
  const status = state.status === 'in-progress' ? 'live' : state.status;
  const outcome = state.status === 'in-progress' ? null : state.outcome;
  const sameStatus = m.status === 'voided' || m.status === status;
  return { folds: true, same: sameStatus && canonicalJson(m.outcome) === canonicalJson(outcome) };
}
