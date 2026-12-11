import type { LeagueView, PlayerView } from '@edgepong/contracts';
import { useEffect, useState, type ReactNode } from 'react';
import { CoreProvider } from '../../shared/api/core';
import { seededRandom } from '../../shared/lib/random';
import { ErrorBoundary } from '../../shared/ui';
import { createPrototypeWorld, type PrototypeWorld } from './prototype-world';

export type Loaded = {
  world: PrototypeWorld;
  /** Every player of the world, as the core lists them, by id. */
  views: ReadonlyMap<string, PlayerView>;
  /** The world's league, as the core lists it (its default rules open the settings). */
  league: LeagueView;
};

async function load(seed: number): Promise<Loaded> {
  const world = await createPrototypeWorld({ random: seededRandom(seed) });
  const listed = await world.core.players.list(world.ctx, {});
  if (!listed.ok) throw new Error(`catalog: ${listed.error.code}`);
  const leagues = await world.core.leagues.list(world.ctx, {});
  if (!leagues.ok) throw new Error(`catalog: ${leagues.error.code}`);
  const league = leagues.value.find((l) => l.id === world.leagueId);
  if (league === undefined) throw new Error('catalog: the prototype league is not listed');
  return { world, views: new Map(listed.value.map((p) => [p.id, p])), league };
}

/**
 * Builds the prototype world once and gives it to `children` inside a CoreProvider and an ErrorBoundary (what a
 * session throws, e.g. a storage failure, shows there; Try again restarts the flow). Shows a `data-catalog-pending`
 * box until it is built, and an alert if it cannot be (so the sweep fails on it visibly).
 */
export function FlowGate({
  seed,
  children,
}: {
  seed: number;
  children: (loaded: Loaded) => ReactNode;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    load(seed).then(
      (l) => {
        if (live) setLoaded(l);
      },
      (error: unknown) => {
        reportError(error); // the alert shows the message only; keep the stack and cause
        if (live) setFailed(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      live = false;
    };
  }, [seed]);
  if (failed !== null) {
    return (
      <p role="alert" className="p-4">
        {`catalog: the prototype world was not built: ${failed}`}
      </p>
    );
  }
  if (loaded === null) return <div data-catalog-pending className="h-dvh" />;
  const { core, ctx, ids } = loaded.world;
  return (
    <CoreProvider core={core} ctx={ctx} ids={ids}>
      <ErrorBoundary>{children(loaded)}</ErrorBoundary>
    </CoreProvider>
  );
}
