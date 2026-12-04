import { describeStoreContract } from '@edgepong/app-core/testing';
import { afterEach } from 'vitest';
import { openIndexedDbStore, type IndexedDbStore } from './index.js';

// Deterministic database names (06 §5: no randomness); every store is closed after its test.
let opened = 0;
const open: IndexedDbStore[] = [];
afterEach(() => {
  for (const store of open.splice(0)) store.close();
});

describeStoreContract('indexeddb', async () => {
  const store = await openIndexedDbStore({ name: `contract-${++opened}` });
  open.push(store);
  return store;
});
