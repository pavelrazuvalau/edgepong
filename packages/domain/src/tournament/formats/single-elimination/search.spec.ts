import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../../shared/random.js';
import { createBoard, FREE, type Board, type Pick } from './board.js';
import { fill, type Rule, type Search } from './search.js';

const picks: Pick[] = [0, 1, 2, 3].map((index) => ({
  index,
  key: undefined,
  nth: 1,
  needsBye: false,
}));
const census = {
  picks,
  loose: [],
  keyFirst: [],
  keyTotals: [],
  keyHolders: [],
  keyless: 4,
  keylessHolders: 0,
};
const anyFree = (board: Board): number[] => [1, 2, 3, 4].filter((p) => board.cells[p - 1] === FREE);

function search(rules: Rule[], left: number): Search {
  return {
    board: createBoard(4, census, 0),
    picks,
    rules,
    candidates: anyFree,
    random: seededRandom('s'),
    budget: { left },
  };
}

describe('fill (lot-ordered backtracking)', () => {
  it('reports budget, not impossible, when the budget runs out inside a dead end', () => {
    // Without a budget this dead end would be proven impossible after 4 · 3 · 2 placements.
    const never: Rule = { allows: () => true, open: (b) => b.placed < 4 };
    const s = search([never], 5);
    expect(fill(s)).toBe('budget');
    expect(s.board.cells).toEqual([FREE, FREE, FREE, FREE]);
  });

  it('fills every place when the rules allow it', () => {
    const s = search([], 100);
    expect(fill(s)).toBe('found');
    expect([...s.board.cells].sort()).toEqual([0, 1, 2, 3]);
  });

  it('proves a dead end impossible and leaves the board as it was', () => {
    const never: Rule = { allows: () => true, open: (b) => b.placed < 3 };
    const s = search([never], 100);
    expect(fill(s)).toBe('impossible');
    expect(s.board.cells).toEqual([FREE, FREE, FREE, FREE]);
    expect(s.board.placed).toBe(0);
  });

  it('reports an exhausted budget (not impossible) and leaves the board unchanged', () => {
    const s = search([], 2);
    expect(fill(s)).toBe('budget');
    expect(s.budget.left).toBe(0);
    expect(s.board.cells).toEqual([FREE, FREE, FREE, FREE]);
  });

  it('keeps only places every rule allows', () => {
    const lastOnly: Rule = {
      allows: (_b, pick, p) => pick.index !== 0 || p === 4,
      open: () => true,
    };
    const s = search([lastOnly], 100);
    expect(fill(s)).toBe('found');
    expect(s.board.cells[3]).toBe(0);
  });
});
