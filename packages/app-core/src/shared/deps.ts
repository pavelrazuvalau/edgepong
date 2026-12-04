import type { Clock } from './clock.js';
import type { IdGenerator } from './id-generator.js';
import type { CoreLogger } from './logger.js';
import type { Store } from './store.js';

/** Everything a use case needs from its environment: the core holds no I/O, time or randomness of its own. */
export interface CoreDeps {
  readonly store: Store;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: CoreLogger;
}
