import { describeInvariants, describeJourneys } from '@edgepong/app-core/testing';
import { openIndexedDbStore } from './index.js';

const makeStore = () => openIndexedDbStore({ name: crypto.randomUUID() });

describeJourneys('indexeddb', makeStore);
describeInvariants('indexeddb', makeStore);
