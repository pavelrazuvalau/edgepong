import '../../../shared/i18n';
import { FlowGate, type Loaded } from '../../flows/flow-gate';
import { NewMatchFlow } from '../../flows/new-match-flow';
import type { Story } from '../../model/types';

/**
 * `?seed=<digits>` (up to nine) seeds the toss and the world's ids (default 1; e2e/catalog/flows.spec.ts knows what seed 1
 * draws). Anything else falls back to the default.
 */
function seedOf(search: string): number {
  const given = new URLSearchParams(search).get('seed') ?? '';
  return /^\d{1,9}$/.test(given) ? Number(given) : 1;
}

/** A prototype flow (spec §13): the new-match slices over a real app core on the in-memory store. */
export const flowStory = (
  id: string,
  title: string,
  opponent: (players: Loaded['world']['players']) => string,
): Story => ({
  id: `flows/${id}`,
  title,
  surface: 'page',
  layout: 'screen',
  render: () => {
    const seed = seedOf(window.location.search);
    return (
      <FlowGate seed={seed}>
        {(loaded) => (
          <NewMatchFlow loaded={loaded} opponent={opponent(loaded.world.players)} seed={seed} />
        )}
      </FlowGate>
    );
  },
});
