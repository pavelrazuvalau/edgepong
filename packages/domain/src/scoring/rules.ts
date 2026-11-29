import { domainError, type DomainError } from '../shared/domain-error.js';
import { createRegistry, type Registry } from '../shared/registry.js';
import { err, ok, type Result } from '../shared/result.js';

export type GamesToWin = 1 | 2 | 3 | 4;
export type PointsPerGame = 11 | 21;

export interface MatchRules {
  readonly gamesToWin: GamesToWin;
  readonly pointsPerGame: PointsPerGame;
  readonly winBy: 2;
  readonly servesPerTurn: 2 | 5;
  readonly deuceServesPerTurn: 1;
  readonly swapEndsInDecider: boolean;
}

export type RulesErrorCode = 'RULES_INVALID';

export interface RuleThresholds {
  readonly deuceAt: 10 | 20;
  readonly endsSwapAt: 5 | 10;
  readonly expediteMaxTotal: 18 | 38;
}

export interface ScoringPreset {
  readonly id: 'ittf-11' | 'legacy-21';
  rules(gamesToWin: GamesToWin): MatchRules;
}

const invalid = (field: string): Result<never, DomainError<RulesErrorCode>> =>
  err(domainError('RULES_INVALID', { field }));

const fieldChecks: readonly (readonly [string, (r: Record<string, unknown>) => boolean])[] = [
  ['gamesToWin', (r) => [1, 2, 3, 4].includes(r['gamesToWin'] as number)],
  ['pointsPerGame', (r) => r['pointsPerGame'] === 11 || r['pointsPerGame'] === 21],
  ['winBy', (r) => r['winBy'] === 2],
  [
    'servesPerTurn',
    (r) =>
      (r['servesPerTurn'] === 2 || r['servesPerTurn'] === 5) &&
      !(r['pointsPerGame'] === 21 && r['servesPerTurn'] === 2),
  ],
  ['deuceServesPerTurn', (r) => r['deuceServesPerTurn'] === 1],
  ['swapEndsInDecider', (r) => typeof r['swapEndsInDecider'] === 'boolean'],
];

/** Checks fields in declaration order and reports the first bad one. */
export function validateRules(input: unknown): Result<MatchRules, DomainError<RulesErrorCode>> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return invalid('rules');
  }
  const r = input as Record<string, unknown>;
  for (const [field, isValid] of fieldChecks) {
    if (!isValid(r)) return invalid(field);
  }
  return ok(r as unknown as MatchRules);
}

export function thresholds(rules: MatchRules): RuleThresholds {
  const long = rules.pointsPerGame === 21;
  return {
    deuceAt: long ? 20 : 10,
    endsSwapAt: long ? 10 : 5,
    expediteMaxTotal: long ? 38 : 18,
  };
}

export const scoringPresets: Registry<ScoringPreset> = createRegistry<ScoringPreset>([
  {
    id: 'ittf-11',
    rules: (gamesToWin) => ({
      gamesToWin,
      pointsPerGame: 11,
      winBy: 2,
      servesPerTurn: 2,
      deuceServesPerTurn: 1,
      swapEndsInDecider: true,
    }),
  },
  {
    id: 'legacy-21',
    rules: (gamesToWin) => ({
      gamesToWin,
      pointsPerGame: 21,
      winBy: 2,
      servesPerTurn: 5,
      deuceServesPerTurn: 1,
      swapEndsInDecider: true,
    }),
  },
]);
