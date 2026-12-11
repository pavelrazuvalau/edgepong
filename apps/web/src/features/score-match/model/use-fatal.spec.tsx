import { act, renderHook } from '@testing-library/react';
import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFatal } from './use-fatal';

const caught: unknown[] = [];
const report = vi.fn();

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    caught.push(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The hook on match B, under a boundary that records what it throws. */
function onMatchB(reactStrictMode = false) {
  const hook = renderHook(() => useFatal('B'), {
    wrapper: ({ children }) => <Boundary>{children}</Boundary>,
    reactStrictMode,
  });
  return hook.result.current;
}

beforeEach(() => {
  caught.length = 0;
  report.mockReset();
  vi.stubGlobal('reportError', report);
  vi.spyOn(console, 'error').mockImplementation(() => undefined); // React logs each caught error
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useFatal', () => {
  it("throws the current match's fatal to the boundary and reports nothing", () => {
    const fail = onMatchB();
    act(() => fail({ matchId: 'B', thrown: 'b' }));
    expect(caught).toEqual(['b']);
    expect(report).not.toHaveBeenCalled();
  });

  it.each([
    ['current then stale', 'B', 'A'],
    ['stale then current', 'A', 'B'],
  ])(
    'two fatals in one tick (%s): the current one is thrown, the stale one reported once',
    (_, first, second) => {
      const fail = onMatchB();
      act(() => {
        fail({ matchId: first, thrown: first });
        fail({ matchId: second, thrown: second });
      });
      expect(caught).toEqual(['B']);
      expect(report).toHaveBeenCalledExactlyOnceWith('A');
    },
  );

  it('two stale fatals in one tick are both reported once and nothing is thrown', () => {
    const fail = onMatchB();
    act(() => {
      fail({ matchId: 'A', thrown: 'a1' });
      fail({ matchId: 'A', thrown: 'a2' });
    });
    expect(caught).toEqual([]);
    expect(report.mock.calls).toEqual([['a1'], ['a2']]);
  });

  it('two current fatals in one tick: the first is thrown, the second reported once', () => {
    const fail = onMatchB();
    act(() => {
      fail({ matchId: 'B', thrown: 'b1' });
      fail({ matchId: 'B', thrown: 'b2' });
    });
    expect(caught).toEqual(['b1']);
    expect(report).toHaveBeenCalledExactlyOnceWith('b2');
  });

  it('under StrictMode a stale fatal is still reported once', () => {
    const fail = onMatchB(true);
    act(() => {
      fail({ matchId: 'A', thrown: 'a' });
      fail({ matchId: 'B', thrown: 'b' });
    });
    expect(caught).toEqual(['b']);
    expect(report).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('a throw held for a match the screen leaves before it renders is reported once, not thrown', () => {
    const hook = renderHook(({ id }) => useFatal(id), {
      wrapper: ({ children }) => <Boundary>{children}</Boundary>,
      initialProps: { id: 'B' },
    });
    act(() => {
      hook.result.current({ matchId: 'B', thrown: 'b' });
      hook.rerender({ id: 'C' });
    });
    hook.rerender({ id: 'B' }); // back on B: a fresh screen, not its old error
    expect(caught).toEqual([]);
    expect(report).toHaveBeenCalledExactlyOnceWith('b');
    act(() => hook.result.current({ matchId: 'B', thrown: 'b2' })); // a later throw is held again
    expect(caught).toEqual(['b2']);
  });
});
