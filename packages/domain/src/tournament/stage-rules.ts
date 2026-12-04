/**
 * The match rules of a tournament stage (TR-8, MT-2): every stage config carries `rules:
 * MatchRules`, checked by scoring's `validateRules`, and every result a stage accepts is checked
 * against them by scoring's `validateOutcome`. Shared by the formats so the rules live in one place.
 */
import {
  validateOutcome,
  validateRules,
  type MatchOutcome,
  type MatchRules,
} from '../scoring/index.js';
import { domainError } from '../shared/domain-error.js';
import { err, ok, type Result } from '../shared/result.js';
import type { TournamentError } from './format.js';
import type { FixtureId } from './ids.js';

/**
 * A fresh copy of valid rules, or `CONFIG_INVALID { field }`: `rules` when the value is missing
 * or not an object, else `rules.<field>` naming the first bad field (`validateRules` order).
 */
export function validateStageRules(input: unknown): Result<MatchRules, TournamentError> {
  const rules = validateRules(input);
  if (rules.ok) return ok(rules.value);
  const field = rules.error.details?.['field'];
  return err(
    domainError('CONFIG_INVALID', {
      field: field === 'rules' ? 'rules' : `rules.${String(field)}`,
    }),
  );
}

/**
 * `null` when `outcome` is a valid result under the stage rules, else `RESULT_INVALID
 * { fixtureId, game, problem }` with scoring's game index and problem (`validateOutcome`).
 */
export function outcomeError(
  rules: MatchRules,
  fixtureId: FixtureId,
  outcome: MatchOutcome,
): TournamentError | null {
  const valid = validateOutcome(rules, outcome);
  return valid.ok ? null : domainError('RESULT_INVALID', { fixtureId, ...valid.error.details });
}
