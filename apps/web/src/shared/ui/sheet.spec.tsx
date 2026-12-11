import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider } from './motion';
import { Sheet } from './sheet';

function Harness({ onClose = () => undefined }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <MotionProvider>
      <button type="button" onClick={() => setOpen(true)}>
        Open sheet
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Parent close
      </button>
      <Sheet
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Referee"
      >
        <button type="button">First action</button>
        <p>Body text</p>
      </Sheet>
    </MotionProvider>
  );
}

// Motion keeps its media query in a module-level singleton, so the wrapper hook is stubbed (see use-reduced-motion.spec).
const reducedMotion = vi.hoisted(() => ({ value: false }));
vi.mock('./motion/use-reduced-motion', () => ({ useReducedMotion: () => reducedMotion.value }));
const setPrefersReducedMotion = (value: boolean) => {
  reducedMotion.value = value;
};

const animateSpy = vi.hoisted(() => vi.fn());
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return {
    ...actual,
    animate: (...args: Parameters<typeof actual.animate>) => {
      animateSpy(...args);
      return actual.animate(...args);
    },
  };
});

const dialog = () => document.querySelector('dialog') as HTMLDialogElement;

afterEach(() => {
  animateSpy.mockClear();
  setPrefersReducedMotion(false);
  vi.restoreAllMocks();
});

describe('Sheet', () => {
  it('calls showModal when open and is labelled by its title', () => {
    const show = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    render(
      <MotionProvider>
        <Sheet open onClose={() => undefined} title="Referee">
          <p>Body</p>
        </Sheet>
      </MotionProvider>,
    );
    expect(show).toHaveBeenCalledTimes(1);
    const labelled = screen.getByRole('dialog', { name: 'Referee' });
    expect(labelled).toBe(dialog());
    expect(screen.getByRole('heading', { name: 'Referee' })).toBeInTheDocument();
  });

  it('does not open while open is false', () => {
    const show = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    render(
      <MotionProvider>
        <Sheet open={false} onClose={() => undefined} title="Referee">
          <p>Body</p>
        </Sheet>
      </MotionProvider>,
    );
    expect(show).not.toHaveBeenCalled();
    expect(dialog()).not.toHaveAttribute('open');
  });

  it('Escape (the cancel event) is prevented and asks the parent to close, once', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    const cancel = new Event('cancel', { cancelable: true });
    act(() => {
      dialog().dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a tap on the backdrop (the dialog itself) closes; a tap inside does not', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    fireEvent.click(screen.getByText('Body text'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(dialog());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the Close button closes', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('moves focus into the sheet on open and back to the opener on close', async () => {
    setPrefersReducedMotion(true);
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open sheet' });
    opener.focus();
    fireEvent.click(opener);
    expect(dialog().contains(document.activeElement)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog()).not.toHaveAttribute('open'));
    expect(opener).toHaveFocus();
  });

  it('a parent setting open=false closes the dialog without calling onClose', async () => {
    setPrefersReducedMotion(true);
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    expect(dialog()).toHaveAttribute('open');
    // the modal dialog makes the page inert in a browser; jsdom does not, so the parent button is clicked directly
    fireEvent.click(screen.getByRole('button', { name: 'Parent close', hidden: true }));
    await waitFor(() => expect(dialog()).not.toHaveAttribute('open'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes the dialog exactly once per close', async () => {
    setPrefersReducedMotion(true);
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog()).not.toHaveAttribute('open'));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('can be reopened after closing', async () => {
    setPrefersReducedMotion(true);
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog()).not.toHaveAttribute('open'));
    fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    expect(dialog()).toHaveAttribute('open');
    expect(screen.getByRole('heading', { name: 'Referee' })).toBeInTheDocument();
  });

  it('a native close while the parent still says open asks the parent to close', () => {
    const onClose = vi.fn();
    render(
      <MotionProvider>
        <Sheet open onClose={onClose} title="Referee">
          <p>Body</p>
        </Sheet>
      </MotionProvider>,
    );
    act(() => {
      dialog().close();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('drag down on the handle', () => {
    const drag = (handle: HTMLElement, to: number) => {
      fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: to, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientY: to, pointerId: 1 });
    };
    const open = () => {
      setPrefersReducedMotion(true);
      const onClose = vi.fn();
      render(<Harness onClose={onClose} />);
      fireEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
      const panel = screen.getByTestId('sheet-panel');
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ height: 400 } as DOMRect);
      return { onClose, handle: screen.getByTestId('sheet-handle') };
    };

    it('closes when dragged further than 30% of the sheet height', () => {
      const { onClose, handle } = open();
      drag(handle, 100 + 121);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('springs back (stays open) when dragged less than 30%', () => {
      const { onClose, handle } = open();
      drag(handle, 100 + 119);
      expect(onClose).not.toHaveBeenCalled();
      expect(dialog()).toHaveAttribute('open');
    });

    it('ignores an upward drag', () => {
      const { onClose, handle } = open();
      drag(handle, 100 - 300);
      expect(onClose).not.toHaveBeenCalled();
    });

    it('springs back when the parent refuses the close (open stays true)', async () => {
      setPrefersReducedMotion(true);
      const onClose = vi.fn();
      render(
        <MotionProvider>
          <Sheet open onClose={onClose} title="Referee">
            <p>Body</p>
          </Sheet>
        </MotionProvider>,
      );
      const panel = screen.getByTestId('sheet-panel');
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ height: 400 } as DOMRect);
      animateSpy.mockClear();
      drag(screen.getByTestId('sheet-handle'), 100 + 200);
      expect(onClose).toHaveBeenCalledTimes(1);
      // the parent kept open=true: the sheet is driven back to 0, not left at the drop position
      await waitFor(() =>
        expect(animateSpy).toHaveBeenCalledWith(expect.anything(), 0, expect.anything()),
      );
      expect(dialog()).toHaveAttribute('open');
    });

    it('a cancelled gesture springs back without closing', () => {
      const { onClose, handle } = open();
      fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 400, pointerId: 1 });
      fireEvent.pointerCancel(handle, { pointerId: 1 });
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it('without a MotionProvider it still opens, and closes at once when the parent says so', () => {
    const { rerender } = render(
      <Sheet open onClose={() => undefined} title="Referee">
        <p>Body</p>
      </Sheet>,
    );
    expect(dialog()).toHaveAttribute('open');
    expect(screen.getByText('Body')).toBeInTheDocument();
    rerender(
      <Sheet open={false} onClose={() => undefined} title="Referee">
        <p>Body</p>
      </Sheet>,
    );
    expect(dialog()).not.toHaveAttribute('open');
  });
});
