import { describeStoreContract } from '@edgepong/app-core/testing';
import { openIndexedDbStore } from './index.js';

describeStoreContract('indexeddb', () => openIndexedDbStore({ name: crypto.randomUUID() }));
