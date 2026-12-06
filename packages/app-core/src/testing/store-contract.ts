import { describe } from 'vitest';
import type { Store } from '../shared/store.js';
import {
  describeExpectContract,
  describeVersionContract,
  describeWriteContract,
} from './store-contract-commit.js';
import { describeScopeContract } from './store-contract-scope.js';
import { describeRaceContract } from './store-contract-race.js';
import { describeReplaceAllContract } from './store-contract-replace.js';
import { describeReplaceAllWithinContract } from './store-contract-replace-within.js';
import {
  describeLookupContract,
  describeOrderContract,
  describeSnapshotContract,
} from './store-contract-read.js';
import { describeTournamentContract } from './store-contract-tournaments.js';
import { describeUniqueContract } from './store-contract-unique.js';

/**
 * The behavior every `Store` must have (spec 4a §10): run it against each implementation with a factory that
 * returns a new, empty store per call.
 */
export function describeStoreContract(name: string, makeStore: () => Promise<Store>): void {
  describe(`store contract: ${name}`, () => {
    describeVersionContract(makeStore);
    describeWriteContract(makeStore);
    describeExpectContract(makeStore);
    describeScopeContract(makeStore);
    describeRaceContract(makeStore);
    describeUniqueContract(makeStore);
    describeLookupContract(makeStore);
    describeOrderContract(makeStore);
    describeSnapshotContract(makeStore);
    describeTournamentContract(makeStore);
    describeReplaceAllContract(makeStore);
    describeReplaceAllWithinContract(makeStore);
  });
}
