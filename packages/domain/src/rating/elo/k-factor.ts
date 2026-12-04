import type { EloParams } from './params.js';

export function kFactor(params: EloParams, ratedMatchesBefore: number): number {
  return ratedMatchesBefore < params.provisionalMatches ? params.provisionalK : params.k;
}
