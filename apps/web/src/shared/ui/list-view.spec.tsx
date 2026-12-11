import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { Button } from './button';
import { ListView } from './list-view';

const rows = (n: number) => Array.from({ length: n }, (_, i) => `Item ${i}`);
const renderItem = (s: string) => <span>{s}</span>;

describe('ListView', () => {
  it('shows a busy loading state for null items', () => {
    render(<ListView items={null} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Nothing')).toBeNull();
  });

  it('shows the error in place of the list, with a retry', () => {
    const onRetry = vi.fn();
    render(
      <ListView
        items={rows(3)}
        error="Could not load players"
        onRetry={onRetry}
        renderItem={renderItem}
        empty={{ title: 'Nothing' }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load players');
    expect(screen.queryByText('Item 0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the empty state with its action', () => {
    render(
      <ListView
        items={[]}
        renderItem={renderItem}
        empty={{ title: 'Add your first player', action: <Button variant="primary">Add</Button> }}
      />,
    );
    expect(screen.getByText('Add your first player')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('renders every item of a short list as a list', () => {
    render(<ListView items={rows(3)} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  describe('windowed', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    beforeEach(() => {
      // jsdom has no ResizeObserver; the default stub never fires.
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe() {}
          disconnect() {}
        },
      );
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        value: 560,
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      if (original) Object.defineProperty(HTMLElement.prototype, 'clientHeight', original);
    });

    it('renders only a window of 1000 items, with their position in the set', () => {
      render(<ListView items={rows(1000)} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
      const items = screen.getAllByRole('listitem');
      expect(items.length).toBeLessThan(100);
      expect(items[0]).toHaveAttribute('aria-setsize', '1000');
      expect(items[0]).toHaveAttribute('aria-posinset', '1');
    });

    it('keeps the full height of the list so the scrollbar is right', () => {
      render(<ListView items={rows(1000)} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
      expect(screen.getByRole('list').style.height).toBe('56000px');
    });

    it('shows the slice for the scroll position', () => {
      render(<ListView items={rows(1000)} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
      const scroller = screen.getByRole('region');
      act(() => {
        scroller.scrollTop = 56 * 500;
        fireEvent.scroll(scroller);
      });
      expect(screen.getByText('Item 500')).toBeInTheDocument();
      expect(screen.queryByText('Item 0')).toBeNull();
      const first = within(screen.getByRole('list')).getAllByRole('listitem')[0];
      expect(first).toHaveAttribute('aria-posinset', String(500 - 5 + 1));
      expect(screen.getAllByRole('listitem').length).toBeLessThan(100);
    });

    it('re-measures when the scroller is resized', () => {
      const callbacks: (() => void)[] = [];
      const disconnect = vi.fn();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(cb: () => void) {
            callbacks.push(cb);
          }
          observe() {}
          disconnect = disconnect;
        },
      );
      const { unmount } = render(
        <ListView items={rows(1000)} renderItem={renderItem} empty={{ title: 'Nothing' }} />,
      );
      const before = screen.getAllByRole('listitem').length;
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        value: 1120,
      });
      act(() => callbacks.forEach((cb) => cb()));
      expect(screen.getAllByRole('listitem').length).toBeGreaterThan(before + 5);
      unmount();
      expect(disconnect).toHaveBeenCalled();
    });

    it('takes the region label from the caller', () => {
      render(
        <ListView
          items={rows(1000)}
          label="Players"
          renderItem={renderItem}
          empty={{ title: 'Nothing' }}
        />,
      );
      expect(screen.getByRole('region', { name: 'Players' })).toBeInTheDocument();
    });

    it('makes the scroller keyboard-focusable', () => {
      render(<ListView items={rows(1000)} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
      expect(screen.getByRole('region')).toHaveAttribute('tabindex', '0');
    });

    it('does not window at or below the threshold', () => {
      render(<ListView items={rows(200)} renderItem={renderItem} empty={{ title: 'Nothing' }} />);
      expect(screen.getAllByRole('listitem')).toHaveLength(200);
    });

    it('honours a custom threshold and row height', () => {
      render(
        <ListView
          items={rows(30)}
          windowAbove={10}
          rowHeight={40}
          renderItem={renderItem}
          empty={{ title: 'Nothing' }}
        />,
      );
      expect(screen.getByRole('list').style.height).toBe('1200px');
      expect(screen.getAllByRole('listitem').length).toBeLessThan(30);
    });
  });
});
