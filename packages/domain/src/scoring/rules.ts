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

const isGamesToWin = (v: unknown): v is GamesToWin => v === 1 || v === 2 || v === 3 || v === 4;
const isPoints = (v: unknown): v is PointsPerGame => v === 11 || v === 21;
const isServes = (v: unknown): v is 2 | 5 => v === 2 || v === 5;
const servesMatch = (points: PointsPerGame, serves: 2 | 5): boolean =>
  points === 11 ? serves === 2 : serves === 5;

/** Checks fields in declaration order, reports the first bad one, returns a fresh object. */
export function validateRules(input: unknown): Result<MatchRules, DomainError<RulesErrorCode>> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return invalid('rules');
  }
  const r = input as Readonly<Record<string, unknown>>;
  const { gamesToWin, pointsPerGame, winBy, servesPerTurn, deuceServesPerTurn } = r;
  const { swapEndsInDecider } = r;
  if (!isGamesToWin(gamesToWin)) return invalid('gamesToWin');
  if (!isPoints(pointsPerGame)) return invalid('pointsPerGame');
  if (winBy !== 2) return invalid('winBy');
  if (!isServes(servesPerTurn) || !servesMatch(pointsPerGame, servesPerTurn)) {
    return invalid('servesPerTurn');
  }
  if (deuceServesPerTurn !== 1) return invalid('deuceServesPerTurn');
  if (typeof swapEndsInDecider !== 'boolean') return invalid('swapEndsInDecider');
  return ok({
    gamesToWin,
    pointsPerGame,
    winBy,
    servesPerTurn,
    deuceServesPerTurn,
    swapEndsInDecider,
  });
}

export function thresholds(rules: MatchRules): RuleThresholds {
  const long = rules.pointsPerGame === 21;
  return {
    deuceAt: long ? 20 : 10,
    endsSwapAt: long ? 10 : 5,
    // Law 2.15.2 fixes 18 for 11-point games; 38 for legacy-21 is the project's extension by the
    // same 2 x (points - 2). The lookup keeps the literal type; a test checks the formula.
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
