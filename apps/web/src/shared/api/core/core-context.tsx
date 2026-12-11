import type { AppCore, Ctx, IdGenerator } from '@edgepong/app-core';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** What the screens use of the app core: its use cases, the acting player, and the ids for score events. */
export interface CoreServices {
  readonly core: AppCore;
  readonly ctx: Ctx;
  /** Mints the `eventId` of each score event (the core's idempotency key, LV-9). */
  readonly ids: IdGenerator;
}

const CoreContext = createContext<CoreServices | null>(null);

/**
 * Gives the app core to the tree: the app wires it over IndexedDB (local mode, LM-1), the catalog over the in-memory
 * store.
 */
export function CoreProvider({ core, ctx, ids, children }: CoreServices & { children: ReactNode }) {
  const value = useMemo(() => ({ core, ctx, ids }), [core, ctx, ids]);
  return <CoreContext.Provider value={value}>{children}</CoreContext.Provider>;
}

/** The app core of the nearest `CoreProvider`; a component outside one is a wiring bug, so it throws. */
export function useCore(): CoreServices {
  const services = useContext(CoreContext);
  if (services === null) throw new Error('useCore must be used inside a CoreProvider');
  return services;
}
