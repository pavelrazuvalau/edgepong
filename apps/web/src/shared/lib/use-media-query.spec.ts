import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setMediaMatches } from '../../test-utils/match-media';
import { useMediaQuery } from './use-media-query';

describe('useMediaQuery', () => {
  it('reads the query and follows its changes', () => {
    const { result } = renderHook(() => useMediaQuery('(width >= 820px)'));
    expect(result.current).toBe(false);
    act(() => setMediaMatches('(width >= 820px)', true));
    expect(result.current).toBe(true);
    act(() => setMediaMatches('(width >= 820px)', false));
    expect(result.current).toBe(false);
  });
});
