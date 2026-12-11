// The import as the real repo resolves it: to the package's build output, not its source.
import { createInMemoryStore } from '../../../../../packages/app-core/dist/testing/in-memory-store.js';
export const store = createInMemoryStore;
