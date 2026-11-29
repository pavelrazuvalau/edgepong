import { describe, expect, it } from 'vitest';
import { createRegistry } from './registry.js';
import { err, ok } from './result.js';

describe('createRegistry', () => {
  const elo = { id: 'elo' };
  const glicko = { id: 'glicko' };
  const registry = createRegistry([elo, glicko]);

  it('gets a registered item', () => {
    expect(registry.get('elo')).toEqual(ok(elo));
  });

  it('returns UNKNOWN_STRATEGY for a missing id', () => {
    expect(registry.get('nope')).toEqual(
      err({ code: 'UNKNOWN_STRATEGY', details: { id: 'nope' } }),
    );
  });

  it('lists ids in insertion order', () => {
    expect(registry.ids()).toEqual(['elo', 'glicko']);
  });

  it('throws on duplicate ids', () => {
    expect(() => createRegistry([elo, { id: 'elo' }])).toThrow(Error);
  });
});
