import { describe, expect, it } from 'vitest';
import { domainError } from './domain-error.js';

describe('domainError', () => {
  it('omits details when not given', () => {
    const e = domainError('SOME_CODE');
    expect(e).toEqual({ code: 'SOME_CODE' });
    expect('details' in e).toBe(false);
  });

  it('keeps details when given', () => {
    expect(domainError('SOME_CODE', { id: 'x', n: 1 })).toEqual({
      code: 'SOME_CODE',
      details: { id: 'x', n: 1 },
    });
  });
});
