import { describe, test } from 'vitest';
import { seededRandom } from '../../../shared/random.js';
import type { SeededEntry } from '../../format.js';
import type { EntryId } from '../../ids.js';
import { drawBracket } from './draw.js';

/** `groups` × `perGroup` qualifiers (winners first) plus `keyless` entries after them. */
function entries(groups: number, perGroup: number, keyless: number): SeededEntry[] {
  const keyed = Array.from({ length: groups * perGroup }, (_, i) => `g${(i % groups) + 1}`);
  return [...keyed, ...Array.from({ length: keyless }, () => undefined)].map((key, i) => {
    const e: SeededEntry = { entryId: `e${i + 1}` as EntryId, seed: i + 1 };
    return key === undefined ? e : { ...e, separationKey: key };
  });
}

let lot = 0;

const shapes: [string, SeededEntry[]][] = [
  ['16 groups × 4 + 36 keyless', entries(16, 4, 36)],
  ['32 groups × 3', entries(32, 3, 0)],
  ['22 groups × 3', entries(22, 3, 0)],
];

describe('knockout draw: 128-draws of 66–100 group qualifiers (target < 50 ms per draw, TR-6)', () => {
  for (const [name, list] of shapes) {
    test(`128-draw, ${name}`, async ({ bench }) => {
      await bench(name, () => {
        lot += 1;
        drawBracket(list, seededRandom(`bench/${lot}`));
      }).run();
    });
  }
});
