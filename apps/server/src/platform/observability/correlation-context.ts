import { AsyncLocalStorage } from 'node:async_hooks';

export interface Correlation {
  reqId: string;
  traceId?: string;
  connId?: string;
}

const storage = new AsyncLocalStorage<Correlation>();

export function runWithCorrelation<T>(correlation: Correlation, fn: () => T): T {
  return storage.run(correlation, fn);
}

export function currentCorrelation(): Correlation | undefined {
  return storage.getStore();
}
