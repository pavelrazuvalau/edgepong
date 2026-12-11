import '../../shared/i18n';
import type { Story } from '../story';
import { FlowGate, type Loaded } from './flow-gate';
import { NewMatchFlow } from './new-match-flow';

/**
 * `?seed=<digits>` (up to nine) seeds the toss and the world's ids (default 1; e2e/catalog/flows.spec.ts knows what seed 1
 * draws). Anything else falls back to the default.
 */
function seedOf(search: string): number {
  const given = new URLSearchParams(search).get('seed') ?? '';
  return /^\d{1,9}$/.test(given) ? Number(given) : 1;
}

const flow = (
  id: string,
  title: string,
  opponent: (players: Loaded['world']['players']) => string,
): Story => ({
  id: `flows/${id}`,
  title,
  group: 'Flows',
  surface: 'page',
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

/** The prototype (spec §13): the new-match slices over a real app core on the in-memory store. */
export const flowStories: Story[] = [
  flow(
    'live-match',
    'Live match: settings → toss → scorer → summary (in-memory core)',
    (p) => p.igor,
  ),
  flow(
    'enter-result',
    'Enter result: settings → form → summary, Cyrillic name (in-memory core)',
    (p) => p.anna,
  ),
];
