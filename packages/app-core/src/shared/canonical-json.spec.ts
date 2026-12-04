import { describe, expect, it } from 'vitest';
import { canonicalJson } from './canonical-json.js';

describe('canonicalJson', () => {
  it('sorts object keys at every depth', () => {
    expect(canonicalJson({ b: 1, a: { d: [{ y: 2, x: 1 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[{"x":1,"y":2}]},"b":1}',
    );
  });

  it('is equal for objects that differ only in key order', () => {
    expect(canonicalJson({ k: 20, initialRating: 1500 })).toBe(
      canonicalJson({ initialRating: 1500, k: 20 }),
    );
  });

  it('keeps array order and scalars', () => {
    expect(canonicalJson([3, 'a', true, [1, 2]])).toBe('[3,"a",true,[1,2]]');
  });

  it('omits undefined object fields like JSON.stringify', () => {
    expect(canonicalJson({ a: undefined, b: 1 })).toBe('{"b":1}');
  });
});
