import { act, render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Popover } from './popover';

function Harness() {
  return (
    <>
      <button id="anchor" type="button">
        Info
      </button>
      <Popover anchorId="anchor" label="Rating info">
        <button type="button">Inside action</button>
      </Popover>
    </>
  );
}

const popover = () => screen.getByLabelText('Rating info');

describe('Popover', () => {
  it('is a native auto popover wired to its anchor and named by its label', () => {
    render(<Harness />);
    const anchor = screen.getByRole('button', { name: 'Info' });
    expect(popover()).toHaveAttribute('popover', 'auto');
    expect(anchor.getAttribute('popovertarget')).toBe(popover().id);
    expect(popover().id).not.toBe('');
  });

  it('moves focus to the first control when it opens', () => {
    render(<Harness />);
    // jsdom hides a closed [popover] and cannot focus inside it; an open one is simulated by dropping the attribute
    popover().removeAttribute('popover');
    act(() => {
      popover().dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
    });
    expect(screen.getByRole('button', { name: 'Inside action' })).toHaveFocus();
  });

  it('places itself under the anchor when it opens', () => {
    render(<Harness />);
    const anchor = screen.getByRole('button', { name: 'Info' });
    anchor.getBoundingClientRect = () => ({ left: 20, bottom: 60, right: 80 }) as DOMRect;
    act(() => {
      popover().dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
    });
    expect(popover().style.top).toBe('68px');
    expect(popover().style.left).toBe('20px');
  });

  it('removes the wiring from the anchor on unmount', () => {
    const { unmount } = render(<Harness />);
    const anchor = screen.getByRole('button', { name: 'Info' });
    unmount();
    expect(anchor.hasAttribute('popovertarget')).toBe(false);
  });

  it('does not throw when the anchor does not exist', () => {
    expect(() =>
      render(
        <Popover anchorId="missing" label="Orphan">
          x
        </Popover>,
      ),
    ).not.toThrow();
    fireEvent.click(document.body);
  });

  it('warns in development when its anchor is missing, since nothing could open it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(
      <Popover anchorId="no-such-anchor" label="Rating info">
        <button type="button">Inside action</button>
      </Popover>,
    );
    expect(warn).toHaveBeenCalledWith(
      'Popover "Rating info": no element with id "no-such-anchor" to open it',
    );
    warn.mockRestore();
  });

  it('does not warn when its anchor is there', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(<Harness />);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
