import { describe, expect, it } from 'vitest';
import { other } from './side.js';

describe('other', () => {
  it('flips the side', () => {
    expect(other('A')).toBe('B');
    expect(other('B')).toBe('A');
  });
});
