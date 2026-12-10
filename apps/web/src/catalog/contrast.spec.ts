import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for equal colours, whichever way round', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#16375F', '#16375F')).toBe(1);
  });

  it('matches a known pair (WCAG: #777777 on white is 4.48)', () => {
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it('rejects anything but #rrggbb', () => {
    expect(() => contrastRatio('rgb(0,0,0)', '#FFFFFF')).toThrow(/not a #rrggbb/);
    expect(() => contrastRatio('#fff', '#000000')).toThrow(/not a #rrggbb/);
  });
});
