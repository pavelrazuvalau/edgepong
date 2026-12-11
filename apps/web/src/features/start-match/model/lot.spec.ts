import { describe, expect, it } from 'vitest';
import { choose, drawnLot, lotServer, type Lot } from './lot';

const won = (winner: 'A' | 'B'): Lot => ({ winner, choice: null, answer: null });

describe('the lot and the choice (Law 2.13.1–2.13.2)', () => {
  it('the winner of the lot is the player standing at the drawn end', () => {
    expect(drawnLot('left', 'A')).toEqual(won('A'));
    expect(drawnLot('right', 'A')).toEqual(won('B'));
    expect(drawnLot('left', 'B')).toEqual(won('B'));
  });

  it('nobody serves until the winner has chosen', () => {
    expect(lotServer(won('B'))).toBeNull();
  });

  it('the winner chooses to serve: the winner serves (the opponent chooses the end)', () => {
    expect(lotServer(choose(won('B'), 'serve'))).toBe('B');
  });

  it('the winner chooses to receive: the opponent serves (the opponent chooses the end)', () => {
    expect(lotServer(choose(won('B'), 'receive'))).toBe('A');
  });

  it('the winner chooses the end: nobody serves until the opponent chooses to serve or to receive', () => {
    const end = choose(won('B'), 'end');
    expect(lotServer(end)).toBeNull();
    expect(lotServer({ ...end, answer: 'serve' })).toBe('A');
    expect(lotServer({ ...end, answer: 'receive' })).toBe('B');
  });

  it('a new choice by the winner drops the opponent answer', () => {
    const answered: Lot = { winner: 'A', choice: 'end', answer: 'serve' };
    expect(choose(answered, 'serve')).toEqual({ winner: 'A', choice: 'serve', answer: null });
  });
});
