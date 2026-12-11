// Spec helpers may run on the in-memory store (resolved to the build output, as in the real repo).
import { createInMemoryStore } from '../../../../packages/app-core/dist/testing/in-memory-store.js';
export const store = createInMemoryStore;
