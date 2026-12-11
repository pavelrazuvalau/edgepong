import { describe, expect, it, vi } from 'vitest';
import { setMediaMatches, setPrefersReducedMotion } from './match-media';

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

  it('makes any other query match on request and tells only its listeners', () => {
    const wide = window.matchMedia('(width >= 820px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onWide = vi.fn();
    const onReduced = vi.fn();
    wide.addEventListener('change', onWide);
    reduced.addEventListener('change', onReduced);
    setMediaMatches('(width >= 820px)', true);
    expect(wide.matches).toBe(true);
    expect(onWide).toHaveBeenCalledWith(expect.objectContaining({ matches: true }));
    expect(onReduced).not.toHaveBeenCalled();
    expect(reduced.matches).toBe(false);
  });

  it('resets between tests', () => {
    expect(window.matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(false);
    expect(window.matchMedia('(width >= 820px)').matches).toBe(false);
  });
});
