import { createInMemoryStore } from './in-memory-store.js';
import { describeInvariants } from './invariants.js';
import { describeJourneys } from './journeys.js';

const makeStore = () => Promise.resolve(createInMemoryStore());
// Spec files may read the host environment (the package has no Node types, hence the narrow cast).
const host = globalThis as { process?: { env: Record<string, string | undefined> } };

describeJourneys('in-memory', makeStore, {
  printLog: host.process?.env['EDGEPONG_JOURNEY_LOG'] === '1',
});
describeInvariants('in-memory', makeStore);
