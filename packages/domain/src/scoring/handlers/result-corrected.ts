import { domainError } from '../../shared/domain-error.js';
import { err, ok } from '../../shared/result.js';
import { withScoreFlags } from '../award-point.js';
import type { ScoreEvent } from '../events.js';
import { validateOutcome } from '../validate-result.js';
import type { Handler } from './handler.js';

type ResultCorrected = Extract<ScoreEvent, { type: 'result.corrected' }>;

/**
 * Organizer override: replaces outcome and winner and finishes the match, whatever happened
 * before (played, abandoned, still running) — except while a red card suspends play, when the
 * fold's suspension gate rejects it (`MATCH_SUSPENDED`). Needs a started match or a walkover; may
 * be repeated, and nothing else is accepted afterwards (the generic guards answer
 * `MATCH_FINISHED`).
 */
export const resultCorrected: Handler<ResultCorrected> = (s, e, rules) => {
  if (s.status === 'not-started') return err(domainError('MATCH_NOT_STARTED'));
  const checked = validateOutcome(rules, e.outcome);
  if (!checked.ok) return checked;
  return ok(
    withScoreFlags(
      {
        ...s,
        status: 'finished',
        // Unreachable while suspended (the fold's gate runs first); kept so a finished state never carries one.
        suspendedBy: null,
        winner: e.outcome.winner,
        outcome: e.outcome,
        corrected: true,
      },
      rules,
    ),
  );
};
