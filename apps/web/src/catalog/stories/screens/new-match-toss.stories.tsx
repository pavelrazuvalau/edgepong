import { useEffect, useRef, useState } from 'react';
import { TossControl } from '../../../features/start-match';
import '../../../shared/i18n';
import { seededRandom } from '../../../shared/lib/random';
import { CYRILLIC, LONG, NAMES, newMatchStory } from './new-match-fixtures';
import { Screen } from './new-match-screen';
import type { CatalogItem } from '../../model/types';

/** The seed of the toss stories; e2e/catalog/new-match.spec.ts knows what it draws. */
const TOSS_SEED = 1;

/**
 * Taps the buttons named `taps` in turn as each appears (a lot lands after its flights; at once under reduced
 * motion, as in the sweep), so a story can open at a later step of the toss.
 */
function useScriptedTaps(taps: readonly string[]) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = box.current;
    if (root === null || taps.length === 0) return;
    let next = 0;
    const step = () => {
      const label = taps[next];
      const button = [...root.querySelectorAll('button')].find((b) => b.textContent === label);
      if (button === undefined) return;
      next += 1;
      button.click();
      if (next === taps.length) observer.disconnect();
    };
    const observer = new MutationObserver(step);
    observer.observe(root, { childList: true, subtree: true });
    step();
    return () => observer.disconnect();
  }, [taps]);
  return box;
}

/** The toss over a seeded random source, after the scripted `taps`; the start sent is shown in `data-start`. */
function TossStory({ names, taps = [] }: { names: typeof NAMES; taps?: readonly string[] }) {
  const [random] = useState(() => seededRandom(TOSS_SEED));
  const [start, setStart] = useState('');
  const box = useScriptedTaps(taps);
  return (
    <Screen data-start={start}>
      <div ref={box} className="grid">
        <TossControl names={names} random={random} onStart={(s) => setStart(JSON.stringify(s))} />
      </div>
    </Screen>
  );
}

/** Seed 1 lands the lot on the right end: the player B wins it. */
const LOT = ['Random toss'] as const;
const LOT_END = ['Random toss', 'End'] as const;

export const item: CatalogItem = {
  title: 'New match: toss',
  description: 'Sides and serve over a seeded toss, and the lot with its choices.',
  order: 2,
  stories: [
    newMatchStory('toss', 'New match: sides and serve (seeded toss)', 'table', () => (
      <TossStory names={NAMES} />
    )),
    newMatchStory(
      'toss-long-names',
      'New match: sides and serve, long Cyrillic names',
      'table',
      () => <TossStory names={LONG} />,
    ),
    newMatchStory(
      'toss-lot',
      'New match: Igor won the toss and chooses (seeded lot)',
      'table',
      () => <TossStory names={NAMES} taps={LOT} />,
    ),
    newMatchStory(
      'toss-lot-end-cyrillic',
      'New match: the winner chose the end, the opponent chooses serve or receive (Cyrillic)',
      'table',
      () => <TossStory names={CYRILLIC} taps={LOT_END} />,
    ),
    newMatchStory(
      'toss-lot-long-names',
      'New match: the lot with long Cyrillic names, the winner chose the end',
      'table',
      () => <TossStory names={LONG} taps={LOT_END} />,
    ),
  ],
};
