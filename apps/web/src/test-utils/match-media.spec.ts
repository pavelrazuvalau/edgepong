import { describe, expect, it, vi } from 'vitest';
import { setPrefersReducedMotion } from './match-media';

describe('matchMedia stub', () => {
  it('reports prefers-reduced-motion and is flippable', () => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = vi.fn();
    query.addEventListener('change', onChange);
    expect(query.matches).toBe(false);
    setPrefersReducedMotion(true);
    expect(query.matches).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(window.matchMedia('(min-width: 1px)').matches).toBe(false);
  });

  it('resets between tests', () => {
    expect(window.matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(false);
  });
});
